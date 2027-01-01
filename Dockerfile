FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY main.go ./
COPY cmd ./cmd
COPY web ./web
RUN go generate && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /nightsky .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /nightsky /nightsky
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/nightsky"]
