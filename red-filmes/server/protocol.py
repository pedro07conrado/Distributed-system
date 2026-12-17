"""
Arquivo: protocol.py
Descricao: enquadramento das mensagens no TCP. Como o TCP e um fluxo de bytes,
           cada mensagem Protobuf vai com um prefixo de 4 bytes (big endian, sem
           sinal) dizendo o tamanho dela. Aqui ficam as funcoes pra ler e
           escrever essas mensagens.
Autor: Pedro Conrado Negreiro
Data de criacao: 19/11/2026
Atualizacoes: 27/11/2026
"""

import struct

MAX_MESSAGE_SIZE = 1024 * 1024  # 1 MiB


class ProtocolError(Exception):
    """Mensagem com tamanho invalido ou conexao cortada no meio da mensagem."""


def read_exact(sock, size):
    """
    Le exatamente "size" bytes do socket, juntando varios recv se precisar.

    Parametros:
        sock: socket TCP conectado.
        size: quantidade de bytes a ler.
    Retorno:
        bytes lidos, ou None se a conexao fechou antes do primeiro byte.
    Erros:
        ProtocolError se a conexao fechar no meio da leitura.
    """
    data = bytearray()
    while len(data) < size:
        chunk = sock.recv(size - len(data))
        if not chunk:
            if not data:
                return None
            raise ProtocolError("conexao encerrada no meio da mensagem")
        data.extend(chunk)
    return bytes(data)


def receive_message(sock):
    """
    Recebe uma mensagem: 4 bytes com o tamanho e depois o corpo.

    Parametros:
        sock: socket TCP conectado.
    Retorno:
        bytes do corpo (Protobuf serializado; pode ter 0 bytes, que e uma
        mensagem com todos os campos vazios), ou None se o cliente fechou a conexao.
    Erros:
        ProtocolError se o tamanho passar de 1 MiB ou o corpo vier incompleto.
    """
    header = read_exact(sock, 4)
    if header is None:
        return None
    # garanto o big endian 
    size = struct.unpack("!I", header)[0]
    if size > MAX_MESSAGE_SIZE:
        raise ProtocolError(f"tamanho de mensagem invalido: {size}")
    if size == 0:
        return b""
    body = read_exact(sock, size)
    if body is None:
        raise ProtocolError("conexao encerrada no meio da mensagem")
    return body


def send_message(sock, message):
    """
    Envia uma mensagem Protobuf: 4 bytes com o tamanho + o corpo, numa escrita so.

    Parametros:
        sock: socket TCP conectado.
        message: mensagem Protobuf (ex: Response).
    Retorno:
        None.
    """
    body = message.SerializeToString()
    # ! inidca a ordem de bytes de rede (big endian), e o I indica um inteiro sem sinal de 4 bytes
    sock.sendall(struct.pack("!I", len(body)) + body)
