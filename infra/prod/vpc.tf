# Minimal single-public-subnet VPC (no NAT Gateway, no ALB/NLB, no Elastic IP).
# Zero inbound ports are opened; admin access uses AWS SSM Session Manager
# and application traffic uses outbound Cloudflare Tunnel.

data "aws_availability_zones" "available" {
  state = "available"
}

resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = "${var.project_name}-vpc"
  }
}

# Lock down the VPC's default security group (zero rules).
resource "aws_default_security_group" "default" {
  vpc_id = aws_vpc.main.id
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "${var.project_name}-igw"
  }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.1.0/24"
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = false

  tags = {
    Name = "${var.project_name}-public-subnet"
  }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name = "${var.project_name}-public-rt"
  }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "k3s" {
  name        = "${var.project_name}-k3s-sg"
  description = "Zero-inbound security group for K3s node (SSM + Cloudflare Tunnel egress only)."
  vpc_id      = aws_vpc.main.id

  # Intentionally zero ingress rules: no SSH (22), no HTTP (80), no HTTPS (443), no K8s API (6443).

  # trivy:ignore:AVD-AWS-0104 Outbound HTTPS required for SSM, GHCR, GitHub, Sigstore Rekor, and Cloudflare Tunnel.
  egress {
    description = "Outbound HTTPS (SSM, GHCR, GitHub, Rekor, Cloudflare)"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # trivy:ignore:AVD-AWS-0104 Outbound HTTP required for Ubuntu apt repositories during bootstrap.
  egress {
    description = "Outbound HTTP (Ubuntu apt repositories)"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # trivy:ignore:AVD-AWS-0104 Outbound QUIC/HTTP2 required for Cloudflare Tunnel (cloudflared).
  egress {
    description = "Outbound Cloudflare Tunnel (UDP 7844)"
    from_port   = 7844
    to_port     = 7844
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # trivy:ignore:AVD-AWS-0104 Outbound TCP 7844 fallback for Cloudflare Tunnel (cloudflared).
  egress {
    description = "Outbound Cloudflare Tunnel (TCP 7844)"
    from_port   = 7844
    to_port     = 7844
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # trivy:ignore:AVD-AWS-0104 Outbound DNS for external resolution.
  egress {
    description = "Outbound DNS (UDP 53)"
    from_port   = 53
    to_port     = 53
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # trivy:ignore:AVD-AWS-0104 Outbound DNS over TCP.
  egress {
    description = "Outbound DNS (TCP 53)"
    from_port   = 53
    to_port     = 53
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # trivy:ignore:AVD-AWS-0104 Outbound NTP for TLS and Sigstore clock sync.
  egress {
    description = "Outbound NTP (UDP 123)"
    from_port   = 123
    to_port     = 123
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${var.project_name}-k3s-sg"
  }
}
