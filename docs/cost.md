# What it costs on AWS

Rough monthly figures for us-east-1 at list price, before data transfer and free tiers. Check the AWS Pricing Calculator for your own numbers.

| | nonprod | prod |
|---|---|---|
| EKS control plane ($0.10/hour) | ~$73 | ~$73 |
| EC2 under Auto Mode (small workload) + Auto Mode fee | ~$60–90 | ~$150–250 |
| NAT gateways | 1 × ~$33 | 3 × ~$33 |
| Interface endpoints (4 × 3 AZs) | ~$88 | ~$88 |
| RDS | 2 × t4g.micro ≈ $25 | t4g.medium Multi-AZ ≈ $95 |
| ALB | ~$20 | ~$25 |
| Logs, KMS, Secrets Manager, ECR | ~$15 | ~$25 |
| **Total** | **≈ $380–410** | **≈ $560–660** |

Ways to spend less:

- Drop the interface endpoints in nonprod and route through NAT (saves ~$88, costs NAT data processing).
- Run nonprod only in working hours: scale the Deployments to zero overnight; Auto Mode removes the empty nodes.
- Share one nonprod cluster across several projects with namespaces and Argo CD projects.
