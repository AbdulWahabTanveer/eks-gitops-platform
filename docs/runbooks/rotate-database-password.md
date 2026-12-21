# Rotate a database password

## EKS, CDK-built

Secrets Manager rotates `course/<env>/db` every 30 days on its own. To rotate now:

```bash
aws secretsmanager rotate-secret --secret-id course/prod/db
kubectl -n course-prod annotate externalsecret course-db force-sync="$(date +%s)" --overwrite
kubectl -n course-prod rollout restart deploy/course-course-platform-api
```

## EKS, Terraform-built

The password is write-only. Bump `db_password_version` in the module call and apply; Terraform writes the new password to RDS and to the secret in the same run. Then force-sync and restart as above.

## Live demo

```bash
kubectl -n course-prod create secret generic course-db --dry-run=client -o yaml \
  --from-literal=PGHOST=course-course-platform-postgres --from-literal=PGPORT=5432 \
  --from-literal=PGDATABASE=courses --from-literal=PGUSER=courses --from-literal=PGPASSWORD="$(openssl rand -hex 24)" \
  | kubectl apply -f -
kubectl -n course-prod exec sts/course-course-platform-postgres -- \
  psql -U courses -c "alter user courses password '<the same password>'"
kubectl -n course-prod rollout restart deploy/course-course-platform-api
```
