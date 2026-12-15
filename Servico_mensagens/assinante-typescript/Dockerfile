# Descricao: imagem do assinante (TypeScript): instala as bibliotecas,
#            compila o TypeScript e roda o assinante. O nome e os topicos vem
#            do compose.yaml (command).
# Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
# Data de criacao: 02/12/2026
# Ultima atualizacao: 02/12/2026
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src src
RUN npm run build
ENTRYPOINT ["node", "dist/assinante.js"]
