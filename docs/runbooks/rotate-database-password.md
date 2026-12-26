# Change a database password

The API reads the password when it starts, so every path ends with a restart.

**EKS, built with CDK.** Secrets Manager rotates it every 30 days by itself. To do it now, or to pick up a rotation that just happened (skip the first line):

```bash
aws secretsmanager rotate-secret --secret-id course/prod/db
kubectl -n course-prod annotate externalsecret course-db force-sync="$(date +%s)" --overwrite
kubectl -n course-prod rollout restart deploy/course-course-platform-api
```

**EKS, built with Terraform.** Raise `db_password_version` in the module call and apply. Then the two `kubectl` lines above.

**Live server.** New connections fail between the second and the last command, so be quick.

```bash
PW=$(openssl rand -hex 24)
kubectl -n course-prod exec sts/course-course-platform-postgres -- psql -U courses -c "alter user courses password '$PW'"
kubectl -n course-prod patch secret course-db -p "{\"stringData\":{\"PGPASSWORD\":\"$PW\"}}"
kubectl -n course-prod rollout restart deploy/course-course-platform-api
```
