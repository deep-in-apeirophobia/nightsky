FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod main.go ./
COPY public ./public
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /nightsky .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /nightsky /nightsky
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/nightsky"]
