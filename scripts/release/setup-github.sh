#!/usr/bin/env bash
# The release pipeline's one-time setup in GitHub (ADR 0043, DEPLOYMENT §37.3). The owner runs it on his Mac:
#
#   bash scripts/release/setup-github.sh
#
# It needs `gh` signed in as the repository's owner, and ~/.config/inrp2p/neon-production.env with
# DATABASE_MIGRATOR_URL. It asks for two tokens (Vercel, and a Telegram bot of its own) and does the rest: the two
# environments bound to main (Approve: the owner), their secrets, the AWS role variables and the hold label. Nothing it
# handles is printed. Running it again is safe: it sets the same things again.
set -euo pipefail

REPO=Gatsby01k/INRP2PEXC
ACCOUNT=075774506744
VERCEL_SCOPE=vbms-projects-f484b1c6
VERCEL_PROJECT=prj_tXdwmIn6JeqsC5fHkHPiAJgCHeqw
ENV_FILE="$HOME/.config/inrp2p/neon-production.env"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ask_secret() { local v; read -r -s -p "$1: " v </dev/tty; echo >&2; printf '%s' "$v"; }

gh auth status >/dev/null 2>&1 || { echo "Сначала войди в GitHub CLI: gh auth login"; exit 1; }
[ -f "$ENV_FILE" ] || { echo "Нет файла $ENV_FILE"; exit 1; }
OWNER_ID="$(gh api user --jq .id)"

say "1/5 Окружения release и release-approval: только main, Approve нажимаешь ты"
for ENV in release release-approval; do
  if [ "$ENV" = release-approval ]; then
    BODY="$(jq -n --argjson id "$OWNER_ID" '{reviewers: [{type: "User", id: $id}], prevent_self_review: false, deployment_branch_policy: {protected_branches: false, custom_branch_policies: true}}')"
  else
    BODY='{"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}'
  fi
  gh api -X PUT "repos/$REPO/environments/$ENV" --input - <<<"$BODY" >/dev/null
  gh api "repos/$REPO/environments/$ENV/deployment-branch-policies" --jq '.branch_policies[].name' | grep -qx main \
    || gh api -X POST "repos/$REPO/environments/$ENV/deployment-branch-policies" -f name=main -f type=branch >/dev/null
done
echo "Готово."

say "2/5 Токен Vercel"
echo "vercel.com → аватар → Account Settings → Tokens → Create Token:"
echo "  имя INRP2P release, Scope — команда vbms-projects, Expiration — No Expiration."
VERCEL_TOKEN="$(ask_secret 'Вставь токен (не отображается)')"
[ -n "$VERCEL_TOKEN" ] || { echo "Пусто — остановился."; exit 1; }
curl -fsS -o /dev/null -H "Authorization: Bearer $VERCEL_TOKEN" "https://api.vercel.com/v9/projects/$VERCEL_PROJECT?slug=$VERCEL_SCOPE" \
  || { echo "Этот токен не видит проект на Vercel: проверь Scope (команда vbms-projects) и запусти ещё раз."; exit 1; }
for ENV in release release-approval; do printf '%s' "$VERCEL_TOKEN" | gh secret set VERCEL_TOKEN --repo "$REPO" --env "$ENV"; done
unset VERCEL_TOKEN
echo "Готово."

say "3/5 Доступ миграций к базе — из $ENV_FILE, на экран не выводится"
URL="$(sed -n 's/^DATABASE_MIGRATOR_URL=//p' "$ENV_FILE" | head -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")"
[ -n "$URL" ] || { echo "В $ENV_FILE нет DATABASE_MIGRATOR_URL."; exit 1; }
printf '%s' "$URL" | gh secret set DATABASE_MIGRATOR_URL --repo "$REPO" --env release-approval
unset URL
echo "Готово: он доступен только релизу, который ты одобрил."

say "4/5 Роли AWS и метка hold-release"
gh variable set AWS_RELEASE_READ_ROLE_ARN --repo "$REPO" --body "arn:aws:iam::$ACCOUNT:role/inrp2p-release-read"
gh variable set AWS_RELEASE_ROLE_ARN --repo "$REPO" --body "arn:aws:iam::$ACCOUNT:role/inrp2p-release"
gh label create hold-release --repo "$REPO" --color FBCA04 --description "Не выпускать этот merge автоматически (ADR 0043)" --force >/dev/null
echo "Готово. Сами роли появятся после шага в AWS CloudShell (DEPLOYMENT §37.4)."

say "5/5 Telegram: отдельный бот для сообщений о релизах"
echo "В Telegram: @BotFather → /newbot → имя «INRP2P Release» → скопируй токен."
echo "Затем открой этого нового бота и нажми Start (бот @inrp2p_alerts_bot не подходит: он занят сайтом)."
BOT="$(ask_secret 'Вставь токен бота (Enter — пропустить)')"
if [ -n "$BOT" ]; then
  read -r -p "Нажал Start у нового бота? Тогда Enter " _ </dev/tty
  CHAT="$(curl -fsS "https://api.telegram.org/bot$BOT/getUpdates" | jq -r '[.result[] | (.message // .my_chat_member // empty) | .chat.id] | last // empty')"
  [ -n "$CHAT" ] || { echo "Бот не видит твоего сообщения. Напиши ему что-нибудь и запусти скрипт ещё раз."; exit 1; }
  printf '%s' "$BOT" | gh secret set RELEASE_TELEGRAM_BOT_TOKEN --repo "$REPO"
  printf '%s' "$CHAT" | gh secret set RELEASE_TELEGRAM_CHAT_ID --repo "$REPO"
  curl -fsS -o /dev/null -X POST "https://api.telegram.org/bot$BOT/sendMessage" --data-urlencode "chat_id=$CHAT" \
    --data-urlencode "text=✅ Конвейер релизов подключён. Сюда придут «Выпущено», «Нужен Approve» и проблемы."
  unset BOT
  echo "Отправил проверочное сообщение в Telegram."
else
  echo "Пропущено: сообщения о релизах будут только на странице прогона в GitHub."
fi

say "Готово. Дальше: merge PR, потом одна команда в AWS CloudShell (DEPLOYMENT §37.4)."
