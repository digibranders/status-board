FROM node:22-bookworm-slim AS build
RUN useradd --create-home statusboard
USER statusboard
WORKDIR /home/statusboard
ARG TARGETPLATFORM
COPY --chown=statusboard:statusboard ./build/ ./build/
COPY --chown=statusboard:statusboard build.js build.js
RUN node build.js $TARGETPLATFORM

FROM debian:bookworm-slim AS release
RUN useradd --create-home statusboard
USER statusboard
WORKDIR /home/statusboard
COPY --from=build /home/statusboard/statusboard-push ./statusboard-push

ENTRYPOINT ["/home/statusboard/statusboard-push"]

