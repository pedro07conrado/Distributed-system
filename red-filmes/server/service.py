"""
Arquivo: service.py
Descricao: operacoes do gerenciamento de filmes na colecao movies do MongoDB:
           cadastrar, buscar, atualizar, excluir e listar por ator ou por
           categoria. Cada metodo devolve um Response (Protobuf) ou lanca
           ServiceError com o status do erro (codigo inexistente, campo vazio...).
           Os campos imdb, tomatoes e awards sao ignorados.
Autor: Pedro Conrado Negreiro
Data de criacao: 19/11/2026
Atualizacoes: 27/11/2026
"""

from datetime import datetime
import re

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.collation import Collation

import movies_pb2 as pb

# Campos obrigatorios no cadastro (nome no banco -> nome mostrado no erro).
REQUIRED_FIELDS = {
    "title": "titulo", "year": "ano", "runtime": "duracao", "plot": "sinopse",
    "genres": "categorias", "cast": "elenco", "directors": "diretores",
    "countries": "paises", "type": "tipo",
}
TEXT_FIELDS = ["title", "plot", "fullplot", "rated", "type"]
NUMBER_FIELDS = ["year", "runtime"]
LIST_FIELDS = ["genres", "cast", "directors", "countries"]
LIST_LIMIT = 50
# So esses campos saem do banco (imdb, tomatoes e awards ficam de fora).
PROJECTION = TEXT_FIELDS + NUMBER_FIELDS + LIST_FIELDS + ["released", "num_mflix_comments", "lastupdated"]
# Busca ignorando maiusculas/minusculas ("tom hanks" acha "Tom Hanks").
IGNORE_CASE = Collation(locale="en", strength=2)


class ServiceError(Exception):
    """Erro que volta pro cliente no Response (status + mensagem)."""

    def __init__(self, status, message):
        """
        Parametros:
            status: pb.NOT_FOUND, pb.INVALID_ARGUMENT ou pb.INTERNAL_ERROR.
            message: texto explicando o erro.
        """
        super().__init__(message)
        self.status = status


def to_object_id(movie_id):
    """
    Converte o codigo do filme (texto) no ObjectId do MongoDB.

    Parametros:
        movie_id: codigo digitado pelo usuario (24 caracteres hexadecimais).
    Retorno:
        ObjectId correspondente.
    Erros:
        ServiceError INVALID_ARGUMENT se o codigo estiver vazio ou mal formado.
    """
    movie_id = movie_id.strip()
    if not movie_id:
        raise ServiceError(pb.INVALID_ARGUMENT, "Informe o codigo do filme.")
    if not ObjectId.is_valid(movie_id):
        raise ServiceError(pb.INVALID_ARGUMENT, "Codigo invalido: deve ter 24 caracteres hexadecimais.")
    return ObjectId(movie_id)


def to_document(movie):
    """
    Pega so os campos preenchidos do Movie e monta o documento do MongoDB.
    Texto em branco, numero 0 e lista vazia contam como "nao preenchido".

    Parametros:
        movie: Movie (Protobuf) enviado pelo cliente.
    Retorno:
        dict com os campos preenchidos.
    Erros:
        ServiceError INVALID_ARGUMENT se tiver numero negativo ou data em formato errado.
    """
    document = {}
    for field in TEXT_FIELDS:
        value = getattr(movie, field).strip()
        if value:
            document[field] = value
    for field in NUMBER_FIELDS:
        value = getattr(movie, field)
        if value < 0:
            raise ServiceError(pb.INVALID_ARGUMENT, f"O campo {REQUIRED_FIELDS[field]} nao pode ser negativo.")
        if value > 0:
            document[field] = value
    for field in LIST_FIELDS:
        values = [item.strip() for item in getattr(movie, field) if item.strip()]
        if values:
            document[field] = values
    if movie.released.strip():
        try:
            document["released"] = datetime.strptime(movie.released.strip(), "%Y-%m-%d")
        except ValueError:
            raise ServiceError(pb.INVALID_ARGUMENT, "Data de lancamento invalida: use AAAA-MM-DD.") from None
    return document


def to_number(value):
    """
    Le um numero do banco. Alguns filmes tem texto no lugar (ex: year "1994-1998"
    em series); nesse caso pega os primeiros digitos.

    Parametros:
        value: valor do campo no documento (numero, texto ou None).
    Retorno:
        int (0 se nao tiver numero).
    """
    if isinstance(value, (int, float)):
        return int(value)
    digits = re.match(r"\d+", str(value or ""))
    return int(digits.group()) if digits else 0


def to_movie(document):
    """
    Converte um documento do MongoDB no Movie do Protobuf. Campo que o filme
    nao tem fica vazio.

    Parametros:
        document: dict vindo do MongoDB.
    Retorno:
        Movie (Protobuf).
    """
    movie = pb.Movie(id=str(document["_id"]))
    for field in TEXT_FIELDS + ["lastupdated"]:
        if document.get(field) is not None:
            setattr(movie, field, str(document[field]))
    for field in NUMBER_FIELDS + ["num_mflix_comments"]:
        setattr(movie, field, to_number(document.get(field)))
    for field in LIST_FIELDS:
        getattr(movie, field).extend(str(item) for item in document.get(field) or [])
    if isinstance(document.get("released"), datetime):
        movie.released = document["released"].strftime("%Y-%m-%d")
    return movie


def now():
    """
    Retorno:
        data e hora atual em texto, no formato usado no campo lastupdated.
    """
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


class MovieService:
    """Operacoes remotas sobre a colecao movies."""

    def __init__(self, collection):
        """
        Parametros:
            collection: colecao movies do MongoDB (pymongo).
        """
        self.collection = collection

    def create(self, movie):
        """
        Cadastra um filme. Todos os campos obrigatorios precisam estar preenchidos.

        Parametros:
            movie: Movie (Protobuf) com os dados do filme.
        Retorno:
            Response OK com o filme cadastrado (ja com o codigo gerado).
        Erros:
            ServiceError INVALID_ARGUMENT listando os campos obrigatorios vazios.
        """
        document = to_document(movie)
        missing = [label for field, label in REQUIRED_FIELDS.items() if field not in document]
        if missing:
            raise ServiceError(pb.INVALID_ARGUMENT, "Campos obrigatorios vazios: " + ", ".join(missing) + ".")
        document["num_mflix_comments"] = 0
        document["lastupdated"] = now()
        document["_id"] = self.collection.insert_one(document).inserted_id
        return pb.Response(status=pb.OK, message="Filme cadastrado.", movies=[to_movie(document)])

    def read(self, movie_id):
        """
        Busca um filme pelo codigo.

        Parametros:
            movie_id: codigo do filme.
        Retorno:
            Response OK com o filme.
        Erros:
            ServiceError INVALID_ARGUMENT (codigo vazio/invalido) ou NOT_FOUND.
        """
        document = self.collection.find_one({"_id": to_object_id(movie_id)}, PROJECTION)
        if document is None:
            raise ServiceError(pb.NOT_FOUND, "Filme nao encontrado.")
        return pb.Response(status=pb.OK, message="Filme encontrado.", movies=[to_movie(document)])

    def update(self, movie_id, movie):
        """
        Atualiza so os campos preenchidos; os outros (inclusive imdb, tomatoes
        e awards) continuam como estavam.

        Parametros:
            movie_id: codigo do filme.
            movie: Movie (Protobuf) com os campos novos.
        Retorno:
            Response OK com o filme ja atualizado.
        Erros:
            ServiceError INVALID_ARGUMENT (codigo invalido ou nenhum campo) ou NOT_FOUND.
        """
        object_id = to_object_id(movie_id)
        changes = to_document(movie)
        if not changes:
            raise ServiceError(pb.INVALID_ARGUMENT, "Informe pelo menos um campo para alterar.")
        changes["lastupdated"] = now()
        document = self.collection.find_one_and_update(
            {"_id": object_id}, {"$set": changes},
            projection=PROJECTION, return_document=ReturnDocument.AFTER,
        )
        if document is None:
            raise ServiceError(pb.NOT_FOUND, "Filme nao encontrado.")
        return pb.Response(status=pb.OK, message="Filme atualizado.", movies=[to_movie(document)])

    def delete(self, movie_id):
        """
        Exclui um filme.

        Parametros:
            movie_id: codigo do filme.
        Retorno:
            Response OK com o filme que foi excluido.
        Erros:
            ServiceError INVALID_ARGUMENT (codigo vazio/invalido) ou NOT_FOUND.
        """
        document = self.collection.find_one_and_delete({"_id": to_object_id(movie_id)}, projection=PROJECTION)
        if document is None:
            raise ServiceError(pb.NOT_FOUND, "Filme nao encontrado.")
        return pb.Response(status=pb.OK, message="Filme excluido.", movies=[to_movie(document)])

    def list_by_actor(self, actor):
        """
        Lista filmes em que o ator aparece no elenco.

        Parametros:
            actor: nome completo do ator (maiusculas/minusculas nao importam).
        Retorno:
            Response OK com ate 50 filmes, em ordem de titulo.
        Erros:
            ServiceError INVALID_ARGUMENT se o nome estiver vazio.
        """
        return self.list_by("cast", actor, "Informe o nome do ator.")

    def list_by_genre(self, genre):
        """
        Lista filmes de uma categoria (campo genres, ex: Drama, Comedy).

        Parametros:
            genre: nome da categoria (maiusculas/minusculas nao importam).
        Retorno:
            Response OK com ate 50 filmes, em ordem de titulo.
        Erros:
            ServiceError INVALID_ARGUMENT se a categoria estiver vazia.
        """
        return self.list_by("genres", genre, "Informe a categoria.")

    def list_by(self, field, value, empty_message):
        """
        Lista filmes cuja lista "field" contem "value".

        Parametros:
            field: campo de lista no banco ("cast" ou "genres").
            value: valor procurado.
            empty_message: mensagem de erro se o valor vier vazio.
        Retorno:
            Response OK com ate 50 filmes (pode vir vazio).
        Erros:
            ServiceError INVALID_ARGUMENT se o valor estiver vazio.
        """
        value = value.strip()
        if not value:
            raise ServiceError(pb.INVALID_ARGUMENT, empty_message)
        cursor = (self.collection.find({field: value}, PROJECTION)
                  .collation(IGNORE_CASE).sort("title", 1).limit(LIST_LIMIT))
        movies = [to_movie(document) for document in cursor]
        message = f"{len(movies)} filme(s) encontrado(s)." if movies else "Nenhum filme encontrado."
        if len(movies) == LIST_LIMIT:
            message = f"Mostrando os primeiros {LIST_LIMIT} filmes."
        return pb.Response(status=pb.OK, message=message, movies=movies)
