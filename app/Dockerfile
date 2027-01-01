# syntax=docker/dockerfile:1

FROM golang:1.27.4-alpine3.23 AS builder

WORKDIR /src

ARG VERSION=dev
ARG COMMIT=none

COPY go.mod ./
RUN go mod download

COPY main.go ./
COPY templates/ ./templates/
COPY static/ ./static/

RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -trimpath \
    -ldflags="-s -w -X main.version=${VERSION} -X main.commit=${COMMIT}" \
    -o /out/stub-app .

FROM gcr.io/distroless/static-debian13:nonroot

LABEL org.opencontainers.image.source="https://github.com/Atom-Pch/SureProd" \
      org.opencontainers.image.description="SureProd DevSecOps stub HTTP service" \
      org.opencontainers.image.licenses="MIT"

COPY --from=builder /out/stub-app /stub-app

USER nonroot:nonroot
EXPOSE 8080

ENTRYPOINT ["/stub-app"]
