# argus-frontend 镜像（静态 SPA + 同源 /api 参数化反代）。
# 支持通过 ARGUS_UPSTREAM 环境变量指定后端服务地址（默认 argus:8899），
# nginx:1.27-alpine 启动入口自动用 envsubst 将 /etc/nginx/templates/*.template 渲染至 conf.d。
FROM nginx:1.27-alpine
ENV ARGUS_UPSTREAM=argus:8899
COPY dist/ /usr/share/nginx/html/
COPY deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 80
