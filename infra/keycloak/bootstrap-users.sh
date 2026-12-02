#!/usr/bin/env bash

set -Eeuo pipefail

KCADM_BIN="${KCADM_BIN:-/opt/keycloak/bin/kcadm.sh}"
KEYCLOAK_INTERNAL_URL="${KEYCLOAK_INTERNAL_URL:-http://keycloak:8080}"
KEYCLOAK_REALM="${KEYCLOAK_REALM:-bank-ai}"
KEYCLOAK_ADMIN_USERNAME="${KEYCLOAK_ADMIN_USERNAME:-${KEYCLOAK_ADMIN:-admin}}"

log() {
  printf '[keycloak] %s\n' "$*"
}

fail() {
  printf '[keycloak] ERROR: %s\n' "$*" >&2
  exit 1
}

require_env() {
  local variable_name
  for variable_name in "$@"; do
    [[ -n "${!variable_name:-}" ]] || fail "required environment variable is empty: $variable_name"
  done
}

[[ -x "$KCADM_BIN" ]] || fail "kcadm executable not found: $KCADM_BIN"
[[ "$KEYCLOAK_REALM" == 'bank-ai' ]] || fail 'KEYCLOAK_REALM must remain bank-ai'
require_env \
  KEYCLOAK_ADMIN_PASSWORD \
  KEYCLOAK_BACKEND_CLIENT_SECRET \
  KEYCLOAK_WORKER_CLIENT_SECRET \
  SEED_USER_PASSWORD

# --no-config avoids persisting admin access/refresh tokens or secrets in the
# container filesystem. Each command authenticates against the master realm.
kcadm() {
  local operation="$1"
  shift
  "$KCADM_BIN" "$operation" "$@" \
    --no-config \
    --server "$KEYCLOAK_INTERNAL_URL" \
    --realm master \
    --user "$KEYCLOAK_ADMIN_USERNAME" \
    --password "$KEYCLOAK_ADMIN_PASSWORD"
}

attempt=1
until kcadm get "realms/$KEYCLOAK_REALM" >/dev/null 2>&1; do
  if (( attempt >= 60 )); then
    fail "realm $KEYCLOAK_REALM was not available after 120 seconds"
  fi
  attempt=$((attempt + 1))
  sleep 2
done
log "realm $KEYCLOAK_REALM is available"

extract_first_id() {
  sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1
}

client_internal_id() {
  local client_id="$1"
  local response internal_id
  response="$(kcadm get clients -r "$KEYCLOAK_REALM" -q "clientId=$client_id" --fields id,clientId)"
  internal_id="$(printf '%s\n' "$response" | extract_first_id)"
  [[ -n "$internal_id" ]] || fail "required client is missing: $client_id"
  printf '%s' "$internal_id"
}

frontend_id="$(client_internal_id bank-ai-frontend)"
backend_id="$(client_internal_id bank-ai-backend)"
worker_id="$(client_internal_id bank-ai-worker)"

kcadm update "clients/$frontend_id" -r "$KEYCLOAK_REALM" \
  -s enabled=true \
  -s publicClient=true \
  -s standardFlowEnabled=true \
  -s directAccessGrantsEnabled=false \
  -s serviceAccountsEnabled=false >/dev/null

kcadm update "clients/$backend_id" -r "$KEYCLOAK_REALM" \
  -s enabled=true \
  -s publicClient=false \
  -s serviceAccountsEnabled=true \
  -s directAccessGrantsEnabled=true \
  -s "secret=$KEYCLOAK_BACKEND_CLIENT_SECRET" >/dev/null

kcadm update "clients/$worker_id" -r "$KEYCLOAK_REALM" \
  -s enabled=true \
  -s publicClient=false \
  -s serviceAccountsEnabled=true \
  -s directAccessGrantsEnabled=false \
  -s "secret=$KEYCLOAK_WORKER_CLIENT_SECRET" >/dev/null

# Client demo (chế độ đổi tài khoản, rules.md ngoại lệ Q-J): chỉ chạy khi có secret; không đổi mật khẩu người dùng.
if [[ -n "${KEYCLOAK_DEMO_CLIENT_SECRET:-}" ]]; then
  demo_response="$(kcadm get clients -r "$KEYCLOAK_REALM" -q "clientId=bank-ai-demo" --fields id,clientId)"
  demo_id="$(printf '%s\n' "$demo_response" | extract_first_id)"
  if [[ -z "$demo_id" ]]; then
    log "creating client bank-ai-demo"
    kcadm create clients -r "$KEYCLOAK_REALM" -f /opt/bank/keycloak/demo-client.json >/dev/null
    demo_id="$(client_internal_id bank-ai-demo)"
  fi
  kcadm update "clients/$demo_id" -r "$KEYCLOAK_REALM" \
    -s enabled=true \
    -s publicClient=false \
    -s serviceAccountsEnabled=false \
    -s directAccessGrantsEnabled=true \
    -s "secret=$KEYCLOAK_DEMO_CLIENT_SECRET" >/dev/null
fi

roles=(
  credit_officer
  credit_manager
  document_reviewer
  compliance_officer
  risk_officer
  loan_approver
  auditor
  admin
  credit_appraiser
)
for role in "${roles[@]}"; do
  # Realm import only runs on first start; create roles added later (idempotent).
  if ! kcadm get "roles/$role" -r "$KEYCLOAK_REALM" >/dev/null 2>&1; then
    log "creating realm role $role"
    kcadm create roles -r "$KEYCLOAK_REALM" -s "name=$role" >/dev/null
  fi
  kcadm get "roles/$role" -r "$KEYCLOAK_REALM" >/dev/null || fail "required realm role is missing: $role"
done

user_specs=(
  '10000000-0000-4000-8000-000000000001|credit.officer@example.local|credit_officer|Credit|Officer'
  '10000000-0000-4000-8000-000000000002|credit.manager@example.local|credit_manager|Credit|Manager'
  '10000000-0000-4000-8000-000000000003|document.reviewer@example.local|document_reviewer|Document|Reviewer'
  '10000000-0000-4000-8000-000000000004|compliance@example.local|compliance_officer|Compliance|Officer'
  '10000000-0000-4000-8000-000000000005|approver@example.local|loan_approver|Loan|Approver'
  '10000000-0000-4000-8000-000000000006|auditor@example.local|auditor|Audit|Officer'
  '10000000-0000-4000-8000-000000000007|admin@example.local|admin|System|Administrator'
  '10000000-0000-4000-8000-000000000008|appraiser@example.local|credit_appraiser|Credit|Appraiser'
  '10000000-0000-4000-8000-000000000009|risk@example.local|risk_officer|Risk|Officer'
  '10000000-0000-4000-8000-000000000010|director.hn@example.local|loan_approver|Branch|Director'
  '10000000-0000-4000-8000-000000000011|approver2@example.local|loan_approver|Thu Ha|Pham'
  '10000000-0000-4000-8000-000000000012|appraiser2@example.local|credit_appraiser|Appraiser|Second'
)

for specification in "${user_specs[@]}"; do
  IFS='|' read -r expected_id username role first_name last_name <<< "$specification"
  response="$(kcadm get users -r "$KEYCLOAK_REALM" -q "username=$username" -q exact=true --fields id,username)"
  user_id="$(printf '%s\n' "$response" | extract_first_id)"

  if [[ -z "$user_id" ]]; then
    log "creating demo identity $username"
    # Users API ignores a client-supplied id; partialImport keeps it, so the
    # token subject equals identity.employee.identity_subject.
    partial_file="$(mktemp)"
    trap 'rm -f "$partial_file"' EXIT
    printf '{"ifResourceExists":"SKIP","users":[{"id":"%s","username":"%s","email":"%s","enabled":true,"emailVerified":true}]}' \
      "$expected_id" "$username" "$username" > "$partial_file"
    kcadm create partialImport -r "$KEYCLOAK_REALM" -f "$partial_file" >/dev/null
    rm -f "$partial_file"
    response="$(kcadm get users -r "$KEYCLOAK_REALM" -q "username=$username" -q exact=true --fields id,username)"
    user_id="$(printf '%s\n' "$response" | extract_first_id)"
  fi

  [[ "$user_id" == "$expected_id" ]] || \
    fail "identity subject mismatch for $username: expected $expected_id, got ${user_id:-missing}"

  kcadm update "users/$user_id" -r "$KEYCLOAK_REALM" \
    -s "username=$username" \
    -s "email=$username" \
    -s "firstName=$first_name" \
    -s "lastName=$last_name" \
    -s enabled=true \
    -s emailVerified=true \
    -s 'requiredActions=[]' >/dev/null
  kcadm set-password -r "$KEYCLOAK_REALM" \
    --userid "$user_id" \
    --new-password "$SEED_USER_PASSWORD" >/dev/null
  kcadm add-roles -r "$KEYCLOAK_REALM" \
    --uid "$user_id" \
    --rolename "$role" >/dev/null
done

# Đăng nhập Google cho Quản trị (giai đoạn demo, rules.md Q-J-demo-google). Tài khoản Google được LIÊN KẾT vào chính
# người dùng admin@example.local (token vẫn mang sub của admin nên quyền, đổi vai demo và nhật ký kiểm toán giữ nguyên).
# Luồng đăng nhập lần đầu chỉ liên kết với người dùng đã có trùng email, không tạo người dùng mới: tài khoản Google khác bị từ chối.
# Email riêng và khóa Google chỉ nằm trong infra/.env.local, không nằm trong mã nguồn hay CSDL nghiệp vụ.
if [[ -n "${GOOGLE_CLIENT_ID:-}" && -n "${GOOGLE_CLIENT_SECRET:-}" && -n "${DEMO_ADMIN_GOOGLE_EMAIL:-}" ]]; then
  flow_alias='google-link-existing-only'
  if ! kcadm get "authentication/flows" -r "$KEYCLOAK_REALM" --fields alias | grep -q "\"$flow_alias\""; then
    log "creating first-broker-login flow $flow_alias"
    kcadm create authentication/flows -r "$KEYCLOAK_REALM" \
      -s "alias=$flow_alias" -s providerId=basic-flow -s topLevel=true -s builtIn=false \
      -s 'description=Chỉ liên kết với người dùng đã có trùng email; không tạo người dùng mới' >/dev/null
    for provider in idp-detect-existing-broker-user idp-auto-link; do
      kcadm create "authentication/flows/$flow_alias/executions/execution" -r "$KEYCLOAK_REALM" -s "provider=$provider" >/dev/null
    done
    executions="$(kcadm get "authentication/flows/$flow_alias/executions" -r "$KEYCLOAK_REALM")"
    for execution_id in $(printf '%s\n' "$executions" | sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p'); do
      printf '{"id":"%s","requirement":"REQUIRED"}' "$execution_id" | \
        kcadm update "authentication/flows/$flow_alias/executions" -r "$KEYCLOAK_REALM" -f - >/dev/null
    done
  fi
  idp_settings=(
    -s alias=google -s providerId=google -s enabled=true -s trustEmail=true -s storeToken=false -s hideOnLogin=true
    -s "firstBrokerLoginFlowAlias=$flow_alias"  -s 'displayName=Google'
    -s "config.clientId=$GOOGLE_CLIENT_ID" -s "config.clientSecret=$GOOGLE_CLIENT_SECRET"
    -s 'config.defaultScope=openid email profile' -s 'config.syncMode=IMPORT'
  )
  if kcadm get "identity-provider/instances/google" -r "$KEYCLOAK_REALM" >/dev/null 2>&1; then
    kcadm update "identity-provider/instances/google" -r "$KEYCLOAK_REALM" "${idp_settings[@]}" >/dev/null
  else
    log 'creating identity provider google'
    kcadm create identity-provider/instances -r "$KEYCLOAK_REALM" "${idp_settings[@]}" >/dev/null
  fi
  admin_response="$(kcadm get users -r "$KEYCLOAK_REALM" -q username=admin@example.local -q exact=true --fields id,username)"
  admin_uid="$(printf '%s\n' "$admin_response" | extract_first_id)"
  [[ -n "$admin_uid" ]] || fail 'admin@example.local is missing'
  kcadm update "users/$admin_uid" -r "$KEYCLOAK_REALM" -s "email=$DEMO_ADMIN_GOOGLE_EMAIL" -s emailVerified=true >/dev/null
  log 'google login linked to the admin identity (email from .env.local)'
fi

log 'client secrets and twelve demo identities were reconciled without storing passwords in realm JSON'
