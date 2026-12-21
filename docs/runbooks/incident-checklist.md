# Incident checklist

1. **Is it the last deploy?** Argo CD → the environment's Application → History. If the problem started with a sync, [roll back](rollback.md) first and investigate after.
2. **What is failing?** Grafana "Course Platform: service health": which route, error ratio, p95 latency, available replicas.
3. **Pods.** `kubectl -n course-prod get pods`, then `kubectl -n course-prod describe pod <pod>` for restarts, OOMKilled or failed probes. Logs are JSON: `kubectl -n course-prod logs deploy/course-course-platform-api | jq 'select(.level=="error")'`.
4. **Database.** `/readyz` fails when the API cannot reach Postgres, so the pod drops out of the Service. On RDS, check Performance Insights and the `postgresql` log group.
5. **Capacity.** HPA status: `kubectl -n course-prod get hpa`. On EKS Auto Mode, nodes are added on demand; pending pods show the reason in `kubectl get events`.
6. **Write it down.** Timeline, cause and the fix as a pull request. Any manual change made during the incident goes back into Git, or Argo CD will undo it.
