insert into courses (slug, title, summary, level, minutes) values
  ('kubernetes-foundations', 'Kubernetes Foundations', 'Pods, Deployments, Services and the reconciliation loop, taught by running a real app.', 'beginner', 95),
  ('gitops-with-argo-cd', 'GitOps with Argo CD', 'Git as the source of truth: app-of-apps, ApplicationSets, sync waves and safe rollbacks.', 'intermediate', 120),
  ('infrastructure-as-code-on-aws', 'Infrastructure as Code on AWS', 'The same EKS platform in AWS CDK and Terraform, and when to choose each.', 'intermediate', 140),
  ('production-readiness', 'Production Readiness', 'Probes, disruption budgets, graceful shutdown, autoscaling and the metrics that matter.', 'advanced', 110);

insert into lessons (course_id, position, title, minutes)
select c.id, l.position, l.title, l.minutes from courses c
join (values
  ('kubernetes-foundations', 1, 'What the control plane actually does', 20),
  ('kubernetes-foundations', 2, 'Deployments and rolling updates', 25),
  ('kubernetes-foundations', 3, 'Services, DNS and Ingress', 25),
  ('kubernetes-foundations', 4, 'Config, Secrets and why they differ', 25),
  ('gitops-with-argo-cd', 1, 'Pull vs push deployments', 20),
  ('gitops-with-argo-cd', 2, 'App-of-apps and ApplicationSets', 35),
  ('gitops-with-argo-cd', 3, 'Promotion by pull request', 30),
  ('gitops-with-argo-cd', 4, 'Rolling back with git revert', 35),
  ('infrastructure-as-code-on-aws', 1, 'VPC layout for EKS', 30),
  ('infrastructure-as-code-on-aws', 2, 'EKS with CDK, tested with assertions', 40),
  ('infrastructure-as-code-on-aws', 3, 'The same cluster in Terraform', 40),
  ('infrastructure-as-code-on-aws', 4, 'IRSA, secrets and least privilege', 30),
  ('production-readiness', 1, 'Liveness, readiness and startup probes', 25),
  ('production-readiness', 2, 'Draining connections on SIGTERM', 25),
  ('production-readiness', 3, 'HPA and PodDisruptionBudgets', 30),
  ('production-readiness', 4, 'RED metrics and alerting', 30)
) as l(slug, position, title, minutes) on l.slug = c.slug;
