# Descricao: imagem do classificador (Java): compila as classes com as
#            bibliotecas da pasta lib e roda o Classificador.
# Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
# Data de criacao: 02/12/2026
# Ultima atualizacao: 02/12/2026
FROM eclipse-temurin:17-jdk
WORKDIR /app
COPY lib lib
COPY src src
RUN javac -encoding UTF-8 -cp "lib/*" -d out src/*.java
CMD ["java", "-cp", "out:lib/*", "Classificador"]
