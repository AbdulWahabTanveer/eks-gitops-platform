# The same platform as infra/cdk: VPC, EKS Auto Mode, one Postgres per environment, External Secrets
# through Pod Identity, and Argo CD bootstrapped onto gitops/clusters/eks-<stage>/apps.

locals {
  name = "course-${var.stage}"
  prod = var.stage == "prod"
  tags = merge(var.tags, { project = "eks-gitops-platform", stage = var.stage, managed-by = "terraform" })
}

data "aws_partition" "current" {}
data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

################################################################################
# Network: public (load balancers, NAT), private (nodes and pods), isolated (RDS)
################################################################################

module "vpc" {
  #checkov:skip=CKV_TF_1:Registry modules are pinned by version and checksummed in .terraform.lock.hcl; commit hashes apply to git sources.
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 6.9"

  name = local.name
  cidr = var.vpc_cidr
  azs  = var.availability_zones

  public_subnets   = [for i, _ in var.availability_zones : cidrsubnet(var.vpc_cidr, 8, i)]
  private_subnets  = [for i, _ in var.availability_zones : cidrsubnet(var.vpc_cidr, 3, i + 1)] # /19: one VPC IP per pod
  database_subnets = [for i, _ in var.availability_zones : cidrsubnet(var.vpc_cidr, 8, i + 200)]

  enable_nat_gateway     = true
  single_nat_gateway     = var.single_nat_gateway
  one_nat_gateway_per_az = !var.single_nat_gateway

  create_database_subnet_group       = true
  create_database_subnet_route_table = true # no route to the internet

  manage_default_security_group  = true
  default_security_group_ingress = []
  default_security_group_egress  = []

  enable_flow_log                                 = true
  create_flow_log_cloudwatch_log_group            = true
  create_flow_log_cloudwatch_iam_role             = true
  flow_log_traffic_type                           = "REJECT"
  flow_log_cloudwatch_log_group_retention_in_days = 30

  public_subnet_tags  = { "kubernetes.io/role/elb" = 1 }
  private_subnet_tags = { "kubernetes.io/role/internal-elb" = 1 }

  tags = local.tags
}

module "vpc_endpoints" {
  #checkov:skip=CKV_TF_1:Registry modules are pinned by version and checksummed in .terraform.lock.hcl; commit hashes apply to git sources.
  source  = "terraform-aws-modules/vpc/aws//modules/vpc-endpoints"
  version = "~> 6.9"

  vpc_id                     = module.vpc.vpc_id
  create_security_group      = true
  security_group_name_prefix = "${local.name}-endpoints-"
  security_group_rules = {
    https_from_vpc = { cidr_blocks = [var.vpc_cidr], description = "HTTPS from inside the VPC" }
  }

  endpoints = merge(
    { s3 = { service = "s3", service_type = "Gateway", route_table_ids = module.vpc.private_route_table_ids } },
    { for svc in ["ecr.api", "ecr.dkr", "sts", "secretsmanager"] : replace(svc, ".", "_") => {
      service             = svc
      private_dns_enabled = true
      subnet_ids          = module.vpc.private_subnets
    } }
  )

  tags = local.tags
}

################################################################################
# EKS Auto Mode
################################################################################

module "eks" {
  #checkov:skip=CKV_TF_1:Registry modules are pinned by version and checksummed in .terraform.lock.hcl; commit hashes apply to git sources.
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 21.30"

  name               = local.name
  kubernetes_version = var.kubernetes_version

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  # AWS runs the nodes, CNI, CoreDNS, EBS CSI and load balancing (docs/adr/0003-eks-auto-mode.md).
  compute_config = {
    enabled    = true
    node_pools = ["system", "general-purpose"]
  }

  endpoint_private_access      = true
  endpoint_public_access       = true
  endpoint_public_access_cidrs = var.admin_cidrs

  enabled_log_types = ["api", "audit", "authenticator", "controllerManager", "scheduler"]
  encryption_config = { resources = ["secrets"] } # with a module-managed, rotating KMS key

  enable_cluster_creator_admin_permissions = false
  access_entries = { for i, arn in var.admin_role_arns : "admin-${i}" => {
    principal_arn = arn
    policy_associations = {
      admin = {
        policy_arn   = "arn:${data.aws_partition.current.partition}:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
        access_scope = { type = "cluster" }
      }
    }
  } }

  tags = local.tags
}

################################################################################
# Databases: one per environment, credentials written to Secrets Manager.
# The password is ephemeral and write-only, so it never appears in plan output or in state.
################################################################################

resource "aws_kms_key" "data" {
  description             = "${local.name}: RDS storage, Performance Insights and database secrets"
  enable_key_rotation     = true
  deletion_window_in_days = local.prod ? 30 : 7
  tags                    = local.tags
}

# Account root keeps control of the key (so IAM policies can grant use); the services that use it
# are named explicitly.
resource "aws_kms_key_policy" "data" {
  key_id = aws_kms_key.data.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AccountRoot"
        Effect    = "Allow"
        Principal = { AWS = "arn:${data.aws_partition.current.partition}:iam::${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "RdsAndSecretsManager"
        Effect    = "Allow"
        Principal = { AWS = "*" }
        Action    = ["kms:Encrypt", "kms:Decrypt", "kms:ReEncrypt*", "kms:GenerateDataKey*", "kms:CreateGrant", "kms:DescribeKey"]
        Resource  = "*"
        Condition = {
          StringEquals = {
            "kms:CallerAccount" = data.aws_caller_identity.current.account_id
            "kms:ViaService"    = ["rds.${data.aws_region.current.region}.amazonaws.com", "secretsmanager.${data.aws_region.current.region}.amazonaws.com"]
          }
        }
      },
    ]
  })
}

resource "aws_iam_role" "rds_monitoring" {
  name_prefix = "${local.name}-rds-mon-"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "monitoring.rds.amazonaws.com" }
  }] })
  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "rds_monitoring" {
  role       = aws_iam_role.rds_monitoring.name
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
}

resource "aws_security_group" "db" {
  name_prefix = "${local.name}-db-"
  description = "Postgres, reachable from EKS only"
  vpc_id      = module.vpc.vpc_id
  tags        = local.tags
}

resource "aws_vpc_security_group_ingress_rule" "db_from_eks" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = module.eks.cluster_primary_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
  description                  = "EKS pods and nodes"
}

resource "aws_db_parameter_group" "postgres" {
  name_prefix = "${local.name}-pg17-"
  family      = "postgres17"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
  parameter {
    name  = "log_min_duration_statement"
    value = "500"
  }

  lifecycle { create_before_destroy = true }
}

ephemeral "random_password" "db" {
  for_each         = toset(var.environments)
  length           = 32
  override_special = "!#$%^&*()-_=+[]{}<>:?"
}

resource "aws_db_instance" "course" {
  for_each = toset(var.environments)
  #checkov:skip=CKV_AWS_293:Deletion protection comes from var.db and is on in prod (envs/prod); off in nonprod so environments can be torn down.
  #checkov:skip=CKV_AWS_157:Multi-AZ comes from var.db and is on in prod; nonprod stays single-AZ to save cost.

  identifier     = "course-${each.key}"
  engine         = "postgres"
  engine_version = "17"
  instance_class = var.db.instance_class

  db_name             = "courses"
  username            = "courses"
  password_wo         = ephemeral.random_password.db[each.key].result
  password_wo_version = var.db_password_version

  allocated_storage     = var.db.allocated_storage
  max_allocated_storage = var.db.allocated_storage * 4
  storage_type          = "gp3"
  storage_encrypted     = true
  kms_key_id            = aws_kms_key.data.arn

  db_subnet_group_name   = module.vpc.database_subnet_group_name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = var.db.multi_az
  parameter_group_name   = aws_db_parameter_group.postgres.name
  ca_cert_identifier     = "rds-ca-rsa2048-g1"

  iam_database_authentication_enabled = true
  performance_insights_enabled        = true
  performance_insights_kms_key_id     = aws_kms_key.data.arn
  monitoring_interval                 = 60
  monitoring_role_arn                 = aws_iam_role.rds_monitoring.arn
  enabled_cloudwatch_logs_exports     = ["postgresql", "upgrade"]
  auto_minor_version_upgrade          = true

  backup_retention_period   = var.db.backup_retention_period
  deletion_protection       = var.db.deletion_protection
  skip_final_snapshot       = !local.prod
  final_snapshot_identifier = local.prod ? "course-${each.key}-final" : null
  copy_tags_to_snapshot     = true

  tags = merge(local.tags, { environment = each.key })
}

resource "aws_secretsmanager_secret" "db" {
  for_each = toset(var.environments)
  #checkov:skip=CKV2_AWS_57:The password is write-only (never in state); rotate by bumping var.db_password_version, which updates RDS and this secret together.
  name        = "course/${each.key}/db"
  kms_key_id  = aws_kms_key.data.arn
  description = "Connection details for the ${each.key} course database (read by External Secrets)"
  tags        = local.tags
}

resource "aws_secretsmanager_secret_version" "db" {
  for_each  = toset(var.environments)
  secret_id = aws_secretsmanager_secret.db[each.key].id
  secret_string_wo = jsonencode({
    host     = aws_db_instance.course[each.key].address
    port     = aws_db_instance.course[each.key].port
    dbname   = "courses"
    username = "courses"
    password = ephemeral.random_password.db[each.key].result
  })
  secret_string_wo_version = var.db_password_version
}

################################################################################
# External Secrets: Pod Identity role that can read only this stage's database secrets
################################################################################

data "aws_iam_policy_document" "eso_trust" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]
    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "eso" {
  statement {
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
    resources = [for env in var.environments : "arn:${data.aws_partition.current.partition}:secretsmanager:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:secret:course/${env}/*"]
  }
}

resource "aws_iam_role" "eso" {
  name_prefix        = "${local.name}-eso-"
  assume_role_policy = data.aws_iam_policy_document.eso_trust.json
  tags               = local.tags
}

resource "aws_iam_role_policy" "eso" {
  role   = aws_iam_role.eso.id
  policy = data.aws_iam_policy_document.eso.json
}

resource "aws_eks_pod_identity_association" "eso" {
  cluster_name    = module.eks.cluster_name
  namespace       = "external-secrets"
  service_account = "external-secrets"
  role_arn        = aws_iam_role.eso.arn
}

################################################################################
# Argo CD bootstrap. After this, Git is the source of truth (including for Argo CD itself).
################################################################################

resource "helm_release" "argocd" {
  name             = "argocd"
  repository       = "https://argoproj.github.io/argo-helm"
  chart            = "argo-cd"
  version          = var.argocd_chart_version
  namespace        = "argocd"
  create_namespace = true
  wait             = true
  timeout          = 600

  values = [yamlencode({
    dex     = { enabled = false }
    configs = { params = { "server.insecure" = true } }
  })]

  depends_on = [module.eks]
}

resource "helm_release" "root_app" {
  name       = "root"
  repository = "https://argoproj.github.io/argo-helm"
  chart      = "argocd-apps"
  version    = "2.0.10"
  namespace  = "argocd"

  values = [yamlencode({
    applications = {
      root = {
        namespace  = "argocd"
        project    = "default"
        finalizers = ["resources-finalizer.argocd.argoproj.io"]
        source = {
          repoURL        = var.gitops_repo
          targetRevision = "main"
          path           = "gitops/clusters/eks-${var.stage}/apps"
        }
        destination = { server = "https://kubernetes.default.svc", namespace = "argocd" }
        syncPolicy  = { automated = { prune = true, selfHeal = true } }
      }
    }
  })]

  depends_on = [helm_release.argocd]
}
