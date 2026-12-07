FROM rust:1-bookworm AS build
WORKDIR /src
COPY desktop-rust ./desktop-rust
COPY firefox/search-engine/gateway/search.html ./firefox/search-engine/gateway/search.html
RUN cargo build --manifest-path desktop-rust/Cargo.toml --release --bin linden-search

FROM debian:bookworm-slim
RUN useradd --system --home /nonexistent --shell /usr/sbin/nologin linden \
    && mkdir -p /data \
    && chown -R linden:linden /data
COPY --from=build /src/desktop-rust/target/release/linden-search /usr/local/bin/linden-search
ENV PORT=8787 HOST=0.0.0.0
EXPOSE 8787
USER linden
CMD ["linden-search"]
