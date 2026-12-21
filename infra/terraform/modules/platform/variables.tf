variable "stage" {
  description = "nonprod or prod"
  type        = string
  validation {
    condition     = contains(["nonprod", "prod"], var.stage)
    error_message = "stage must be nonprod or prod."
  }
}

variable "environments" {
  description = "Namespaces Argo CD deploys into on this cluster; each gets its own database"
  type        = list(string)
}

variable "vpc_cidr" {
  type = string
}

variable "availability_zones" {
  type    = list(string)
  default = ["us-east-1a", "us-east-1b", "us-east-1c"]
}

variable "single_nat_gateway" {
  description = "One NAT gateway for the whole VPC (cheaper) instead of one per AZ (resilient)"
  type        = bool
}

variable "kubernetes_version" {
  type    = string
  default = "1.35"
}

variable "admin_cidrs" {
  description = "CIDRs allowed to reach the public Kubernetes API endpoint"
  type        = list(string)
  validation {
    condition     = !contains(var.admin_cidrs, "0.0.0.0/0")
    error_message = "The Kubernetes API must not be open to the whole internet."
  }
}

variable "admin_role_arns" {
  description = "IAM roles given cluster-admin through EKS access entries"
  type        = list(string)
  default     = []
}

variable "db" {
  type = object({
    instance_class          = string
    multi_az                = bool
    allocated_storage       = number
    backup_retention_period = number
    deletion_protection     = bool
  })
}

variable "db_password_version" {
  description = "Bump to rotate the database passwords (write-only, never stored in state)"
  type        = number
  default     = 1
}

variable "gitops_repo" {
  type    = string
  default = "https://github.com/AbdulWahabTanveer/eks-gitops-platform.git"
}

variable "argocd_chart_version" {
  type    = string
  default = "10.20.12"
}

variable "tags" {
  type    = map(string)
  default = {}
}
