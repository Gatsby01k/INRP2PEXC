#!/usr/bin/env bash
# The worker's stack, brought to the template on main (ADR 0043, DEPLOYMENT §37.4). Run it in AWS CloudShell, us-east-1:
#
#   curl -fsSL https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/update-stack.sh | bash
#
# or, with the template uploaded to CloudShell yourself (Actions → Upload file):  bash update-stack.sh inrp2p-aws.json
#
# It changes only what the template changes: every parameter keeps its value (the worker's image and count included).
# It reads the change set itself instead of leaving the judgement to a "y" (2026-12-02: a change set of seven rows,
# three of them expected, was answered "y"):
#   - never applied here: a change to the worker's secret beyond its description (the template holds only its
#     placeholder), a removal, a replacement of anything but the task definition, and a change to the worker while the
#     stack's image or count is not what the worker runs — the change set is deleted and the output goes to Claude;
#   - the worker's restart (its task definition or service) runs only on the typed word "restart";
#   - the rest (roles, the image repository's settings, the logs, the stack's outputs) on "y".
# It is the one AWS step the release pipeline cannot do itself — the pipeline's role may not change IAM or the
# template, by design.
set -euo pipefail
# The template is read as UTF-8 whatever CloudShell's locale is: a template stored with mangled characters never matches
# main's again, and the release refuses the worker until it does (2026-12-02).
export AWS_CLI_FILE_ENCODING=UTF-8

STACK=inrp2p-worker
REGION=us-east-1
SOURCE="${1:-https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/inrp2p-aws.json}"
WORK="$(mktemp -d)"
TEMPLATE="$WORK/inrp2p-aws.json"
CHANGES="$WORK/changes.json"

if [ -f "$SOURCE" ]; then cp "$SOURCE" "$TEMPLATE"; else curl -fsSL "$SOURCE" -o "$TEMPLATE"; fi
jq -e '.Resources.WorkerService' "$TEMPLATE" >/dev/null || { echo "Это не шаблон воркера: $SOURCE"; exit 1; }

STACK_JSON="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" --query 'Stacks[0]' --output json)"
param() { jq -r --arg k "$1" '[.Parameters[]? | select(.ParameterKey == $k) | .ParameterValue][0] // ""' <<<"$STACK_JSON"; }

# Every parameter the stack has and the template still knows keeps its value; a new one takes its default.
PARAMS=()
for key in $(jq -r '.Parameters[]?.ParameterKey' <<<"$STACK_JSON"); do
  if jq -e --arg k "$key" '.Parameters | has($k)' "$TEMPLATE" >/dev/null; then PARAMS+=("ParameterKey=$key,UsePreviousValue=true"); fi
done

NAME="inrp2p-owner-$(date -u +%Y%m%d-%H%M%S)"
drop() { aws cloudformation delete-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" >/dev/null 2>&1 || true; }
cancel() { drop; echo "Отменено. Ничего не изменилось."; exit 0; }
refuse() { drop; echo; printf '%s\n' "$@"; echo "Ничего не изменилось. Пришли весь этот вывод Claude."; exit 1; }
tail16() { if [ "${#1}" -gt 16 ]; then printf '…%s' "${1: -16}"; else printf '%s' "$1"; fi; }
# Whatever fails before the change set runs, it does not stay behind, and the owner is told nothing changed.
trap 'drop; echo "Ничего не изменилось. Пришли весь этот вывод Claude."' ERR

aws cloudformation create-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" \
  --template-body "file://$TEMPLATE" --capabilities CAPABILITY_NAMED_IAM --parameters "${PARAMS[@]}" >/dev/null
if ! aws cloudformation wait change-set-create-complete --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" 2>/dev/null; then
  REASON="$(aws cloudformation describe-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" --query StatusReason --output text)"
  drop
  case "$REASON" in
    *"didn't contain changes"*|*"No updates"*) echo "Стек уже на этом шаблоне — ничего делать не нужно."; exit 0 ;;
    *) echo "AWS не подготовил изменение: $REASON"; exit 1 ;;
  esac
fi
aws cloudformation describe-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" --output json >"$CHANGES"

# One line per resource: its verdict, a tab, and the line shown — what it is, what happens to it, the properties that change
# (names only, never values) and, for a refused one, why. stop: never applied here; worker: the worker restarts; ok: "y".
ROWS="$(jq -r '
  def title: {
      WorkerSecret: "секреты воркера", WorkerTask: "задача воркера", WorkerService: "сервис воркера",
      WorkerRepository: "хранилище образов воркера", WorkerLogs: "журнал воркера", Cluster: "кластер воркера",
      WorkerSecurityGroup: "сеть воркера", WorkerExecutionRole: "права запуска воркера", WorkerTaskRole: "права воркера",
      ImagePushRole: "права сборки образа", ReleaseReadRole: "права выпуска (чтение)", ReleaseRole: "права выпуска",
      GitHubOidcProvider: "вход GitHub в AWS", AuditSealBucket: "хранилище печатей аудита",
      AuditSealBucketPolicy: "доступ к печатям аудита"
    }[.LogicalResourceId] // .LogicalResourceId;
  def happens:
    if .Action == "Add" then "добавится"
    elif .Action == "Remove" then "удалится"
    elif .Replacement == "True" then "пересоздастся"
    elif .Replacement == "Conditional" then "может пересоздаться"
    elif .Action == "Modify" then "изменится"
    else "действие \(.Action)" end;
  # The secret: its description or tags may change (CloudFormation leaves the value alone, 2026-12-02), nothing else.
  def secretLabelOnly:
    .Action == "Modify" and (.Replacement // "False") == "False" and ([.Details[]?] | length) > 0
    and all(.Details[]?.Target; .Attribute == "Tags" or (.Attribute == "Properties" and .Name == "Description"));
  def verdict:
    if .LogicalResourceId == "WorkerSecret" then (if secretLabelOnly then "ok" else "stop" end)
    elif (.Action != "Add" and .Action != "Modify") then "stop"
    elif ((.Replacement == "True" or .Replacement == "Conditional") and .LogicalResourceId != "WorkerTask") then "stop"
    elif (.LogicalResourceId == "WorkerTask" or .LogicalResourceId == "WorkerService") then "worker"
    else "ok" end;
  def why:
    if .LogicalResourceId == "WorkerSecret" then "секреты воркера скрипт не трогает: в шаблоне только их заглушка"
    elif .Action == "Remove" then "удаление не применяю"
    elif .Action != "Add" and .Action != "Modify" then "такое не применяю"
    else "пересоздание не применяю" end;
  .Changes[]? | .ResourceChange // empty
  | ([.Details[]?.Target | select(.Attribute == "Properties") | .Name // empty] | unique | join(", ")) as $props
  | {stop: "✗", worker: "↻", ok: "✓"}[verdict] as $mark
  | "\(verdict)\t  \($mark) \(title) (\(.LogicalResourceId)): \(happens)"
    + (if $props != "" then " — \($props)" else "" end)
    + (if verdict == "stop" then " ← \(why)" elif .LogicalResourceId == "WorkerSecret" then " (сами секреты не меняются)" else "" end)' "$CHANGES")"

echo "Что изменится в стеке $STACK:"
if [ -z "$ROWS" ]; then
  echo "  ✓ только описание стека — ресурсы и воркер не меняются"
else
  cut -f2- <<<"$ROWS"
fi

if grep -q '^stop' <<<"$ROWS"; then
  refuse "✗ Строки с ✗ этот скрипт сам не применяет."
fi

WORD=y
if grep -q '^worker' <<<"$ROWS"; then
  # The new task definition takes the stack's WorkerImage and the service its DesiredCount: both have to be what the
  # worker runs now, or this update would quietly move it to another image or start/stop it.
  CLUSTER="$(aws cloudformation describe-stack-resource --region "$REGION" --stack-name "$STACK" --logical-resource-id Cluster --query StackResourceDetail.PhysicalResourceId --output text)"
  SERVICE="$(aws cloudformation describe-stack-resource --region "$REGION" --stack-name "$STACK" --logical-resource-id WorkerService --query StackResourceDetail.PhysicalResourceId --output text)"
  read -r TASKDEF COUNT < <(aws ecs describe-services --region "$REGION" --cluster "$CLUSTER" --services "$SERVICE" --query 'services[0].[taskDefinition,desiredCount]' --output text)
  IMAGE="$(aws ecs describe-task-definition --region "$REGION" --task-definition "$TASKDEF" --query 'taskDefinition.containerDefinitions[0].image' --output text)"
  STACK_IMAGE="$(param WorkerImage)"
  STACK_COUNT="$(param DesiredCount)"
  if [ "$IMAGE" != "$STACK_IMAGE" ] || [ "$COUNT" != "$STACK_COUNT" ]; then
    WHY=("✗ Воркер сейчас работает не так, как записано в стеке, и это обновление бы его поменяло:")
    [ "$IMAGE" = "$STACK_IMAGE" ] || WHY+=("  образ: работает $(tail16 "$IMAGE"), в стеке $(tail16 "$STACK_IMAGE")")
    [ "$COUNT" = "$STACK_COUNT" ] || WHY+=("  запущено воркеров: $COUNT, в стеке: $STACK_COUNT")
    refuse "${WHY[@]}"
  fi
  echo
  if [ "$COUNT" = 0 ]; then
    echo "↻ Воркер сейчас остановлен и останется остановленным: обновится только описание его задачи."
  else
    echo "↻ Воркер перезапустится на том же образе: 1–3 минуты он не ведёт сделки, потом продолжит сам."
    WORD=restart
  fi
fi

if [ "$WORD" = restart ]; then
  read -r -p "Применить? Напиши restart латиницей и нажми Enter (иначе — отмена): " ANSWER </dev/tty
else
  read -r -p "Применить? (y/N) " ANSWER </dev/tty
fi
[ "$ANSWER" = "$WORD" ] || cancel

trap - ERR
aws cloudformation execute-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME"
echo "Применяю (обычно 1–3 минуты)…"
if aws cloudformation wait stack-update-complete --region "$REGION" --stack-name "$STACK"; then
  echo "Готово. Стек обновлён:"
  aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
else
  echo "Не получилось: $(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text)."
  echo "AWS вернул стек как был. Пришли этот вывод Claude."
  aws cloudformation describe-stack-events --region "$REGION" --stack-name "$STACK" --max-items 15 \
    --query 'StackEvents[?contains(ResourceStatus, `FAILED`)].[LogicalResourceId,ResourceStatusReason]' --output text
  exit 1
fi
