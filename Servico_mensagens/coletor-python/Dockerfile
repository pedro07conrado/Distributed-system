# Descricao: imagem do coletor (Python): instala o pika e roda o coletor.py.
# Autores: Pedro Conrado, Ruan Azevedo, Davi Minakawa
# Data de criacao: 02/12/2026
# Ultima atualizacao: 02/12/2026
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY coletor.py .
COPY dados dados
# -u: mostra os prints na hora (sem guardar em buffer)
CMD ["python", "-u", "coletor.py"]
