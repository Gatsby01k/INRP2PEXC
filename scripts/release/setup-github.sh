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
# A paste, cleaned: no spaces or line ends, and one copy if it went in twice (nothing shows while pasting).
clean_secret() {
  local v half
  v="$(printf '%s' "$1" | tr -d '[:space:]')"
  half=$(( ${#v} / 2 ))
  if [ "$half" -gt 0 ] && [ "${v:0:$half}" = "${v:$half}" ]; then v="${v:0:$half}"; fi
  printf '%s' "$v"
}

# gh may live outside Homebrew, in ~/.local/bin, which a plain zsh does not put on PATH: look there too.
for dir in "$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin; do
  case ":$PATH:" in
    *":$dir:"*) ;;
    *) if [ -d "$dir" ]; then PATH="$PATH:$dir"; fi ;;
  esac
done
export PATH
for tool in gh jq curl; do
  command -v "$tool" >/dev/null || { echo "Не нашёл программу $tool — пришли это сообщение Claude."; exit 1; }
done
LOGIN="$(gh api user --jq .login 2>/dev/null || true)"
[ -n "$LOGIN" ] || { echo "GitHub CLI не вошёл в аккаунт. Выполни: gh auth login — и запусти скрипт ещё раз."; exit 1; }
[ "$(gh api "repos/$REPO" --jq .permissions.admin 2>/dev/null || true)" = true ] \
  || { echo "Аккаунт $LOGIN не может менять настройки $REPO. Войди владельцем: gh auth login"; exit 1; }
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
HAS_VERCEL=yes
for ENV in release release-approval; do
  gh secret list --repo "$REPO" --env "$ENV" --json name --jq '.[].name' 2>/dev/null | grep -qx VERCEL_TOKEN || HAS_VERCEL=no
done
if [ "$HAS_VERCEL" = yes ]; then
  echo "Токен уже сохранён. Просто Enter — оставить как есть, или вставь новый."
else
  echo "vercel.com → аватар → Account Settings → Tokens → Create Token:"
  echo "  имя INRP2P release, Scope — команда «vbm's projects» → All Projects, Expiration — No Expiration."
fi
VERCEL_TOKEN="$(clean_secret "$(ask_secret 'Вставь токен один раз (Cmd+V) и нажми Enter — на экране ничего не появится')")"
if [ -z "$VERCEL_TOKEN" ] && [ "$HAS_VERCEL" = yes ]; then
  echo "Оставил сохранённый токен."
else
  [ -n "$VERCEL_TOKEN" ] || { echo "Пусто — остановился."; exit 1; }
  ANSWER="$(mktemp)"
  trap 'rm -f "$ANSWER"' EXIT
  CODE="$(curl -sS -o "$ANSWER" -w '%{http_code}' -H "Authorization: Bearer $VERCEL_TOKEN" "https://api.vercel.com/v9/projects/$VERCEL_PROJECT?slug=$VERCEL_SCOPE" || true)"
  if [ "$CODE" != 200 ]; then
    if [ "$CODE" = 000 ]; then
      echo "Нет связи с Vercel — проверь интернет и запусти скрипт ещё раз."
    elif [ "$(jq -r '.error.invalidToken // false' "$ANSWER" 2>/dev/null)" = true ]; then
      echo "Vercel не узнал этот токен: похоже, он вставился не целиком. Запусти скрипт ещё раз и вставь токен один раз."
    else
      echo "Vercel ответил $CODE ($(jq -r '.error.message // "без пояснений"' "$ANSWER" 2>/dev/null)): токен не видит проект."
      echo "Создай новый токен со Scope «vbm's projects» → All Projects, старый удали и запусти скрипт ещё раз."
    fi
    exit 1
  fi
  # The release deploys with the Vercel CLI, which first loads the token's user (GET /v2/user). A token that sees the
  # project but has no user passes the check above and stops every release with "Not able to load user".
  CODE="$(curl -sS -o "$ANSWER" -w '%{http_code}' -H "Authorization: Bearer $VERCEL_TOKEN" "https://api.vercel.com/v2/user" || true)"
  if [ "$CODE" != 200 ]; then
    if [ "$CODE" = 000 ]; then
      echo "Нет связи с Vercel — проверь интернет и запусти скрипт ещё раз."
    else
      echo "С этим токеном релиз не запустится (Vercel: $CODE): создай новый со Scope — команда «vbm's projects» → All Projects, Expiration — No Expiration, и запусти скрипт ещё раз."
    fi
    exit 1
  fi
  for ENV in release release-approval; do printf '%s' "$VERCEL_TOKEN" | gh secret set VERCEL_TOKEN --repo "$REPO" --env "$ENV"; done
  echo "Готово."
fi
unset VERCEL_TOKEN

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
HAS_BOT=no
if gh secret list --repo "$REPO" --json name --jq '.[].name' 2>/dev/null | grep -qx RELEASE_TELEGRAM_BOT_TOKEN; then HAS_BOT=yes; fi
if [ "$HAS_BOT" = yes ]; then
  echo "Бот уже подключён. Просто Enter — оставить как есть, или вставь токен другого бота."
else
  echo "В Telegram: @BotFather → /newbot → имя «INRP2P Release» → скопируй токен."
  echo "(Бот @inrp2p_alerts_bot не подходит: он занят сайтом. Токен всегда можно снова взять у @BotFather: /mybots.)"
fi
BOT="$(clean_secret "$(ask_secret 'Токен бота: вставь один раз и нажми Enter (просто Enter — пропустить)')")"
if [ -n "$BOT" ]; then
  BOT_NAME="$(curl -sS "https://api.telegram.org/bot$BOT/getMe" 2>/dev/null | jq -r 'if .ok then .result.username else empty end' 2>/dev/null || true)"
  [ -n "$BOT_NAME" ] || { echo "Telegram не узнал этот токен бота. Скопируй его у @BotFather ещё раз и запусти скрипт снова."; exit 1; }
  CHAT=""
  for _ in 1 2 3 4 5; do
    read -r -p "Открой в Telegram бота @$BOT_NAME, нажми Start (или напиши ему что-нибудь), потом Enter здесь " _ </dev/tty
    UPDATES="$(curl -sS "https://api.telegram.org/bot$BOT/getUpdates" 2>/dev/null || true)"
    if [ "$(printf '%s' "$UPDATES" | jq -r '.error_code // empty' 2>/dev/null)" = 409 ]; then
      echo "Бот @$BOT_NAME уже занят другой программой (похоже, это бот сайта). Создай нового у @BotFather и запусти скрипт ещё раз."
      exit 1
    fi
    CHAT="$(printf '%s' "$UPDATES" | jq -r '[.result[]? | (.message // .my_chat_member // empty) | .chat.id] | last // empty' 2>/dev/null || true)"
    [ -z "$CHAT" ] || break
    echo "Бот @$BOT_NAME пока не видит твоего сообщения."
  done
  [ -n "$CHAT" ] || { echo "Так и не увидел сообщения. Запусти скрипт ещё раз."; exit 1; }
  printf '%s' "$BOT" | gh secret set RELEASE_TELEGRAM_BOT_TOKEN --repo "$REPO"
  printf '%s' "$CHAT" | gh secret set RELEASE_TELEGRAM_CHAT_ID --repo "$REPO"
  curl -fsS -o /dev/null -X POST "https://api.telegram.org/bot$BOT/sendMessage" --data-urlencode "chat_id=$CHAT" \
    --data-urlencode "text=✅ Конвейер релизов подключён. Сюда придут «Выпущено», «Нужен Approve» и проблемы."
  unset BOT
  echo "Отправил проверочное сообщение в Telegram от @$BOT_NAME."
elif [ "$HAS_BOT" = yes ]; then
  echo "Оставил бота как был."
else
  echo "Пропущено: сообщения о релизах будут только на странице прогона в GitHub."
fi

say "Готово. Дальше: merge PR, потом одна команда в AWS CloudShell (DEPLOYMENT §37.4)."
