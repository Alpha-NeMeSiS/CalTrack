FROM python:3.12-slim
ARG GRAPHIFY_REF=v8
RUN pip install --no-cache-dir \
    "graphifyy[mcp,sql] @ https://github.com/Graphify-Labs/graphify/archive/refs/heads/${GRAPHIFY_REF}.zip"
RUN useradd --create-home --uid 10001 graphify
USER graphify
WORKDIR /repo
EXPOSE 8080
ENTRYPOINT ["graphify"]
