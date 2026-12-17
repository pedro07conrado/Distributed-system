"""
   Descricao: implementacao das chamadas remotas do MovieService (proto/movies.proto)
              usando a colecao movies do MongoDB: cadastrar, buscar, atualizar,
              excluir e listar por ator ou por categoria. Os erros (codigo que
              nao existe, codigo invalido, campos vazios) sao devolvidos pro
              cliente com context.abort(status, mensagem).
              Os campos imdb, tomatoes e awards sao ignorados.
   Autor: Pedro Conrado
   Data de criacao: 06/11/2026
   Ultima atualizacao: 17/12/2026
"""

from datetime import datetime
import re

from bson import ObjectId
import grpc
from pymongo import ReturnDocument
from pymongo.collation import Collation

import movies_pb2 as pb          # gerado do .proto: mensagens (Movie, MovieReply...)
import movies_pb2_grpc as rpc    # gerado do .proto: servico (MovieServiceServicer)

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


def log(context, method):
    """
    Mostra no terminal do servidor qual chamada chegou e de quem.
    Entrada: context = contexto da chamada gRPC; method = nome da chamada.
    Saida: nenhuma.
    """
    print(f"{datetime.now():%H:%M:%S} {context.peer()} chamou {method}", flush=True)


def to_object_id(movie_id, context):
    """
    Converte o codigo do filme (texto) no ObjectId do MongoDB.
    Entrada: movie_id = codigo digitado; context = contexto da chamada gRPC.
    Saida: ObjectId. Se o codigo estiver vazio ou invalido, devolve
           INVALID_ARGUMENT pro cliente.
    """
    movie_id = movie_id.strip()
    # context.abort = para a funcao aqui e devolve o erro pro cliente
    if not movie_id:
        context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Informe o codigo do filme.")
    if not ObjectId.is_valid(movie_id):
        context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Codigo invalido: deve ter 24 caracteres hexadecimais.")
    return ObjectId(movie_id)


def to_document(movie, context):
    """
    Pega so os campos preenchidos do Movie e monta o documento do MongoDB.
    Texto em branco, numero 0 e lista vazia contam como "nao preenchido".
    Entrada: movie = Movie enviado pelo cliente; context = contexto da chamada gRPC.
    Saida: dict com os campos preenchidos. Numero negativo ou data em formato
           errado devolvem INVALID_ARGUMENT pro cliente.
    """
    document = {}
    for field in TEXT_FIELDS:
        value = getattr(movie, field).strip()
        if value:
            document[field] = value
    for field in NUMBER_FIELDS:
        value = getattr(movie, field)
        if value < 0:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, f"O campo {REQUIRED_FIELDS[field]} nao pode ser negativo.")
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
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Data de lancamento invalida: use AAAA-MM-DD.")
    return document


def to_number(value):
    """
    Le um numero do banco. Alguns filmes tem texto no lugar (ex: year "1994-1998"
    em series); nesse caso pega os primeiros digitos.
    Entrada: value = valor do campo no documento (numero, texto ou None).
    Saida: int (0 se nao tiver numero).
    """
    if isinstance(value, (int, float)):
        return int(value)
    digits = re.match(r"\d+", str(value or ""))
    return int(digits.group()) if digits else 0


def to_movie(document):
    """
    Converte um documento do MongoDB no Movie do Protobuf.
    Entrada: document = dict vindo do MongoDB.
    Saida: Movie (campo que o filme nao tem fica vazio).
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
    Entrada: nenhuma.
    Saida: data e hora atual em texto, no formato do campo lastupdated.
    """
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


class MovieService(rpc.MovieServiceServicer):
    """
    Chamadas remotas do MovieService. Cada metodo com letra maiuscula e uma linha
    "rpc" do movies.proto, e quem chama esses metodos e o gRPC.
    Todos recebem a mensagem do cliente (ja decodificada) e o context, usado
    pra devolver erros.
    """

    def __init__(self, collection):
        """
        Entrada: collection = colecao movies do MongoDB (pymongo).
        Saida: nenhuma.
        """
        self.collection = collection

    def CreateMovie(self, movie, context):
        """
        Cadastra um filme. Todos os campos obrigatorios precisam estar preenchidos.
        Entrada: movie = Movie com os dados do filme; context = contexto gRPC.
        Saida: MovieReply com o filme cadastrado (ja com o codigo gerado), ou
               INVALID_ARGUMENT listando os campos obrigatorios vazios.
        """
        log(context, "CreateMovie")
        document = to_document(movie, context)
        missing = [label for field, label in REQUIRED_FIELDS.items() if field not in document]
        if missing:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Campos obrigatorios vazios: " + ", ".join(missing) + ".")
        # O servidor preenche esses campos, nao o cliente.
        document["num_mflix_comments"] = 0
        document["lastupdated"] = now()
        document["_id"] = self.collection.insert_one(document).inserted_id
        return pb.MovieReply(message="Filme cadastrado.", movies=[to_movie(document)])

    def GetMovie(self, request, context):
        """
        Busca um filme pelo codigo.
        Entrada: request = MovieId (codigo do filme); context = contexto gRPC.
        Saida: MovieReply com o filme, NOT_FOUND se o codigo nao existir ou
               INVALID_ARGUMENT se o codigo for invalido.
        """
        log(context, "GetMovie")
        document = self.collection.find_one({"_id": to_object_id(request.id, context)}, PROJECTION)
        if document is None:
            context.abort(grpc.StatusCode.NOT_FOUND, "Filme nao encontrado.")
        return pb.MovieReply(message="Filme encontrado.", movies=[to_movie(document)])

    def UpdateMovie(self, movie, context):
        """
        Atualiza so os campos preenchidos; os outros (inclusive imdb, tomatoes
        e awards) continuam como estavam.
        Entrada: movie = Movie com o codigo (id) e os campos novos; context = contexto gRPC.
        Saida: MovieReply com o filme ja atualizado, NOT_FOUND se o codigo nao
               existir ou INVALID_ARGUMENT (codigo invalido ou nenhum campo).
        """
        log(context, "UpdateMovie")
        object_id = to_object_id(movie.id, context)
        changes = to_document(movie, context)
        if not changes:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Informe pelo menos um campo para alterar.")
        changes["lastupdated"] = now()
        # $set troca so esses campos; AFTER devolve o filme ja alterado.
        document = self.collection.find_one_and_update(
            {"_id": object_id}, {"$set": changes},
            projection=PROJECTION, return_document=ReturnDocument.AFTER,
        )
        if document is None:
            context.abort(grpc.StatusCode.NOT_FOUND, "Filme nao encontrado.")
        return pb.MovieReply(message="Filme atualizado.", movies=[to_movie(document)])

    def DeleteMovie(self, request, context):
        """
        Exclui um filme.
        Entrada: request = MovieId (codigo do filme); context = contexto gRPC.
        Saida: MovieReply com o filme que foi excluido, NOT_FOUND se o codigo
               nao existir ou INVALID_ARGUMENT se o codigo for invalido.
        """
        log(context, "DeleteMovie")
        document = self.collection.find_one_and_delete({"_id": to_object_id(request.id, context)},
                                                       projection=PROJECTION)
        if document is None:
            context.abort(grpc.StatusCode.NOT_FOUND, "Filme nao encontrado.")
        return pb.MovieReply(message="Filme excluido.", movies=[to_movie(document)])

    def ListByActor(self, request, context):
        """
        Lista os filmes em que o ator aparece no elenco.
        Entrada: request = Filter (nome completo do ator); context = contexto gRPC.
        Saida: MovieReply com ate 50 filmes em ordem de titulo, ou
               INVALID_ARGUMENT se o nome vier vazio.
        """
        log(context, "ListByActor")
        return self.list_by("cast", request.value, "Informe o nome do ator.", context)

    def ListByGenre(self, request, context):
        """
        Lista os filmes de uma categoria (campo genres, ex: Drama, Comedy).
        Entrada: request = Filter (nome da categoria); context = contexto gRPC.
        Saida: MovieReply com ate 50 filmes em ordem de titulo, ou
               INVALID_ARGUMENT se a categoria vier vazia.
        """
        log(context, "ListByGenre")
        return self.list_by("genres", request.value, "Informe a categoria.", context)

    def list_by(self, field, value, empty_message, context):
        """
        Lista os filmes cuja lista "field" tem o valor procurado.
        Entrada: field = "cast" ou "genres"; value = valor procurado;
                 empty_message = erro se o valor vier vazio; context = contexto gRPC.
        Saida: MovieReply com ate 50 filmes (pode vir vazio).
        """
        value = value.strip()
        if not value:
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, empty_message)
        # Acha os filmes que tem o valor na lista, em ordem de titulo, ate o limite.
        cursor = (self.collection.find({field: value}, PROJECTION)
                  .collation(IGNORE_CASE).sort("title", 1).limit(LIST_LIMIT))
        movies = [to_movie(document) for document in cursor]
        message = f"{len(movies)} filme(s) encontrado(s)." if movies else "Nenhum filme encontrado."
        if len(movies) == LIST_LIMIT:
            message = f"Mostrando os primeiros {LIST_LIMIT} filmes."
        return pb.MovieReply(message=message, movies=movies)
