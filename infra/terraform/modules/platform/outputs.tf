output "cluster_name" {
  value = module.eks.cluster_name
}

output "cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "cluster_certificate_authority_data" {
  value = module.eks.cluster_certificate_authority_data
}

output "kubeconfig_command" {
  value = "aws eks update-kubeconfig --name ${module.eks.cluster_name} --region ${data.aws_region.current.region}"
}

output "vpc_id" {
  value = module.vpc.vpc_id
}

output "database_secret_names" {
  description = "Secrets Manager names for externalSecret.remoteKey in gitops/clusters/eks-<stage>/values"
  value       = { for env, s in aws_secretsmanager_secret.db : env => s.name }
}

output "external_secrets_role_arn" {
  value = aws_iam_role.eso.arn
}
