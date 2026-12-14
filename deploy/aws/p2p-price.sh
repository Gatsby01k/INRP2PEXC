#!/usr/bin/env bash
# The P2P price relay in Mumbai (ADR 0053, DEPLOYMENT §47). Run it in AWS CloudShell, in any region:
#
#   curl -fsSL https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/p2p-price.sh | bash
#
# or, with the template uploaded to CloudShell yourself (Actions → Upload file):  bash p2p-price.sh inrp2p-p2p-price.json
#
# It reads the worker's task role from the worker's stack (inrp2p-worker, us-east-1), creates or updates the stack
# inrp2p-p2p-price in ap-south-1 with that role as the function's only caller, then asks the function once and prints
# what India's P2P market answered. Running it again changes only what the template changes. The worker needs no
# setting and no restart: it calls the function by name every five minutes and takes the P2P market from the next call.
set -euo pipefail
export AWS_CLI_FILE_ENCODING=UTF-8

STACK=inrp2p-p2p-price
REGION=ap-south-1
SOURCE="${1:-https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/inrp2p-p2p-price.json}"
WORK="$(mktemp -d)"
TEMPLATE="$WORK/inrp2p-p2p-price.json"

if [ -f "$SOURCE" ]; then cp "$SOURCE" "$TEMPLATE"; else curl -fsSL "$SOURCE" -o "$TEMPLATE"; fi
jq -e '.Resources.Function.Properties.FunctionName == "inrp2p-p2p-price"' "$TEMPLATE" >/dev/null || { echo "Это не шаблон P2P-цены: $SOURCE"; exit 1; }

ROLE_NAME="$(aws cloudformation describe-stack-resource --region us-east-1 --stack-name inrp2p-worker --logical-resource-id WorkerTaskRole --query StackResourceDetail.PhysicalResourceId --output text)"
ROLE_ARN="$(aws iam get-role --role-name "$ROLE_NAME" --query Role.Arn --output text)"
echo "Роль воркера: $ROLE_ARN"

# A first attempt that failed leaves the stack in ROLLBACK_COMPLETE, holding nothing, and CloudFormation updates no
# such stack: it goes, and the stack is created again.
STATUS="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || true)"
if [ "$STATUS" = "ROLLBACK_COMPLETE" ]; then
  echo "Прошлая попытка не создала стек: удаляю пустой стек и создаю заново."
  aws cloudformation delete-stack --region "$REGION" --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --region "$REGION" --stack-name "$STACK"
fi

aws cloudformation deploy --region "$REGION" --stack-name "$STACK" --template-file "$TEMPLATE" \
  --capabilities CAPABILITY_IAM --parameter-overrides "WorkerTaskRoleArn=$ROLE_ARN" --no-fail-on-empty-changeset

aws lambda invoke --region "$REGION" --function-name inrp2p-p2p-price --cli-binary-format raw-in-base64-out \
  --payload '{"transAmount":"10000","tradeTypes":["BUY","SELL"]}' "$WORK/answer.json" >/dev/null
if jq -e 'has("errorMessage")' "$WORK/answer.json" >/dev/null 2>&1; then
  echo "Функция упала: $(jq -r '.errorMessage' "$WORK/answer.json")"
  echo "Пришли этот вывод Claude."
  exit 1
fi
echo "Binance P2P из Мумбаи, ₹10,000 по UPI:"
jq -r '.answers[] | "  \(if .tradeType == "BUY" then "купить" else "продать" end): HTTP \(.status), объявлений \((.ads // []) | length), лучшие: \([(.ads // [])[0:5][] | .price] | join(" "))\(if .error then " — " + .error else "" end)"' "$WORK/answer.json"
if jq -e '[.answers[] | select(.status == 200 and ((.ads // []) | length) >= 5)] | length == 2' "$WORK/answer.json" >/dev/null; then
  echo "Готово: воркер возьмёт рынок отсюда в течение 5 минут после релиза."
else
  echo "Binance ответил не так, как ждали: пришли этот вывод Claude."
  exit 1
fi
