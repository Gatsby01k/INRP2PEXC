#!/usr/bin/env bash
# The worker's stack, brought to the template on main (ADR 0043, DEPLOYMENT §37.4). Run it in AWS CloudShell, us-east-1:
#
#   curl -fsSL https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/update-stack.sh | bash
#
# or, with the template uploaded to CloudShell yourself (Actions → Upload file):  bash update-stack.sh inrp2p-aws.json
#
# It changes only what the template changes: every parameter keeps its value (the worker's image and count included),
# the change set is shown first and runs only on "y". It is the one AWS step the release pipeline cannot do itself —
# the pipeline's role may not change IAM or the template, by design.
set -euo pipefail

STACK=inrp2p-worker
REGION=us-east-1
SOURCE="${1:-https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/inrp2p-aws.json}"
WORK="$(mktemp -d)"
TEMPLATE="$WORK/inrp2p-aws.json"

if [ -f "$SOURCE" ]; then cp "$SOURCE" "$TEMPLATE"; else curl -fsSL "$SOURCE" -o "$TEMPLATE"; fi
jq -e '.Resources.WorkerService' "$TEMPLATE" >/dev/null || { echo "Это не шаблон воркера: $SOURCE"; exit 1; }

# Every parameter the stack has and the template still knows keeps its value; a new one takes its default.
CURRENT="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" --query 'Stacks[0].Parameters[].ParameterKey' --output text)"
PARAMS=()
for key in $CURRENT; do
  if jq -e --arg k "$key" '.Parameters | has($k)' "$TEMPLATE" >/dev/null; then PARAMS+=("ParameterKey=$key,UsePreviousValue=true"); fi
done

NAME="inrp2p-owner-$(date -u +%Y%m%d-%H%M%S)"
aws cloudformation create-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" \
  --template-body "file://$TEMPLATE" --capabilities CAPABILITY_NAMED_IAM --parameters "${PARAMS[@]}" >/dev/null
if ! aws cloudformation wait change-set-create-complete --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" 2>/dev/null; then
  REASON="$(aws cloudformation describe-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" --query StatusReason --output text)"
  aws cloudformation delete-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" || true
  case "$REASON" in
    *"didn't contain changes"*|*"No updates"*) echo "Стек уже на этом шаблоне — ничего делать не нужно."; exit 0 ;;
    *) echo "AWS не подготовил изменение: $REASON"; exit 1 ;;
  esac
fi

echo "Что изменится в стеке $STACK:"
aws cloudformation describe-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME" \
  --query 'Changes[].ResourceChange.{Action:Action,Resource:LogicalResourceId,Type:ResourceType,Replacement:Replacement}' --output table

read -r -p "Применить? (y/N) " ANSWER </dev/tty
if [ "$ANSWER" != "y" ]; then
  aws cloudformation delete-change-set --region "$REGION" --stack-name "$STACK" --change-set-name "$NAME"
  echo "Отменено. Ничего не изменилось."
  exit 0
fi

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
