/*
 * Arquivo: FileClientHandler.java
 * Descricao: atende um cliente no servidor de arquivos TCP da questao 2. Le as
 *            requisicoes do protocolo binario (ADDFILE, DELETE, GETFILESLIST,
 *            GETFILE), executa na pasta de armazenamento, responde com o
 *            cabecalho de 3 bytes + dados e registra tudo no log.
 * Autor: Pedro Conrado
 * Data de criacao: 27/11/2026
 * Atualizacoes: 28/11/2026
 */

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.DirectoryStream;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.logging.Logger;

/**
 * FileClientHandler: uma instancia por cliente conectado, rodando na propria
 * thread. Os arquivos sao enviados e recebidos byte a byte, com inteiros em big
 * endian, como pede o protocolo.
 */
public class FileClientHandler implements Runnable {
    private final Socket socket;
    private final Path storage;
    private final Logger logger;

    /**
     * Cria o atendente de um cliente.
     *
     * @param socket  socket ja conectado com o cliente
     * @param storage pasta onde ficam os arquivos guardados (server-data)
     * @param logger  logger usado pra registrar os comandos e erros
     */
    public FileClientHandler(Socket socket, Path storage, Logger logger) {
        this.socket = socket;
        this.storage = storage;
        this.logger = logger;
    }

    /**
     * Laco principal da thread: le o cabecalho da requisicao (tipo, comando e
     * nome do arquivo) e chama o metodo do comando. Os streams tem buffer: os
     * bytes continuam sendo lidos e escritos um a um, mas sem uma chamada de
     * rede por byte, e o flush acontece no fim de cada resposta. Encerra quando o
     * cliente fecha a conexao ou manda uma requisicao invalida (nesse caso
     * responde ERROR antes de fechar).
     */
    @Override
    public void run() {
        logger.info("Cliente conectado: " + socket.getRemoteSocketAddress());
        try (socket;
             DataInputStream input = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
             DataOutputStream output = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()))) {
            while (true) {
                int messageType;
                try {
                    messageType = input.readUnsignedByte();
                } catch (EOFException e) {
                    break;
                }
                int command = input.readUnsignedByte();
                int nameSize = input.readUnsignedByte();
                String filename = Protocol.readFilename(input, nameSize);

                if (messageType != Protocol.REQUEST || command < Protocol.ADD_FILE || command > Protocol.GET_FILE) {
                    logger.warning("Solicitação inválida de " + socket.getRemoteSocketAddress()
                            + ": tipo=" + messageType + " comando=" + command);
                    Protocol.sendResponse(output, command, Protocol.ERROR);
                    output.flush();
                    break;
                }
                switch (command) {
                    case Protocol.ADD_FILE -> addFile(filename, input, output);
                    case Protocol.DELETE -> deleteFile(filename, output);
                    case Protocol.GET_FILES_LIST -> listFiles(nameSize, output);
                    case Protocol.GET_FILE -> getFile(filename, output);
                    default -> throw new IllegalStateException();
                }
                output.flush();
            }
        } catch (IOException e) {
            logger.warning("Conexão encerrada com erro: " + e.getMessage());
        }
        logger.info("Cliente desconectado: " + socket.getRemoteSocketAddress());
    }

    /**
     * Comando ADDFILE: recebe o arquivo do cliente. Le o tamanho (4 bytes), grava
     * byte a byte num arquivo temporario e so depois move pro destino, assim nunca
     * fica arquivo pela metade. Se ja existir um arquivo com esse nome, ele e
     * substituido. Responde ERROR se o nome for invalido, o tamanho for 0 (a spec
     * pede de 1 a 2^32 bytes) ou o destino nao for um arquivo comum; nesses casos
     * os bytes enviados sao descartados.
     *
     * @param filename nome do arquivo vindo da requisicao
     * @param input    stream de onde vem o tamanho e o conteudo do arquivo
     * @param output   stream pra escrever a resposta
     * @throws IOException se a conexao cair no meio do envio
     */
    private void addFile(String filename, DataInputStream input, DataOutputStream output) throws IOException {
        long size = Protocol.readFileSize(input);
        Path target = storage.resolve(filename);
        boolean targetIsNotRegularFile = Files.exists(target, LinkOption.NOFOLLOW_LINKS)
                && !Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS);
        if (!Protocol.validFilename(filename) || size == 0 || targetIsNotRegularFile) {
            discardBytes(input, size);
            reply(output, Protocol.ADD_FILE, Protocol.ERROR, filename);
            return;
        }

        Path temporary = Files.createTempFile(storage.resolve(".tmp"), "upload-", ".tmp");
        try {
            try (OutputStream file = new BufferedOutputStream(Files.newOutputStream(temporary))) {
                for (long byteIndex = 0; byteIndex < size; byteIndex++) {
                    file.write(input.readUnsignedByte());
                }
            }
            Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
            reply(output, Protocol.ADD_FILE, Protocol.SUCCESS, filename);
        } catch (IOException e) {
            reply(output, Protocol.ADD_FILE, Protocol.ERROR, filename);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    /**
     * Comando DELETE: apaga um arquivo da pasta de armazenamento. Responde ERROR
     * se o nome for invalido, se nao existir ou se nao for um arquivo comum.
     *
     * @param filename nome do arquivo que vai ser apagado
     * @param output   stream pra escrever a resposta
     * @throws IOException se der erro ao escrever no socket
     */
    private void deleteFile(String filename, DataOutputStream output) throws IOException {
        if (!Protocol.validFilename(filename)) {
            reply(output, Protocol.DELETE, Protocol.ERROR, filename);
            return;
        }
        Path file = storage.resolve(filename);
        try {
            if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                reply(output, Protocol.DELETE, Protocol.ERROR, filename);
                return;
            }
            Files.delete(file);
            reply(output, Protocol.DELETE, Protocol.SUCCESS, filename);
        } catch (IOException e) {
            reply(output, Protocol.DELETE, Protocol.ERROR, filename);
        }
    }

    /**
     * Comando GETFILESLIST: manda a lista de arquivos guardados. A resposta e o
     * cabecalho + 2 bytes com a quantidade + (1 byte de tamanho + nome) pra cada
     * arquivo, em ordem alfabetica. O campo de nome da requisicao precisa ser
     * vazio, senao responde ERROR.
     *
     * @param nameSize tamanho do nome recebido na requisicao (deve ser 0)
     * @param output   stream pra escrever a resposta
     * @throws IOException se der erro ao ler a pasta ou escrever no socket
     */
    private void listFiles(int nameSize, DataOutputStream output) throws IOException {
        if (nameSize != 0) {
            reply(output, Protocol.GET_FILES_LIST, Protocol.ERROR, "nome deve ser vazio");
            return;
        }
        List<String> names = new ArrayList<>();
        try (DirectoryStream<Path> files = Files.newDirectoryStream(storage)) {
            for (Path file : files) {
                String name = file.getFileName().toString();
                if (Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)
                        && Protocol.validFilename(name)) {
                    names.add(name);
                }
            }
        }
        Collections.sort(names);
        if (names.size() > 65535) {
            reply(output, Protocol.GET_FILES_LIST, Protocol.ERROR, "lista excede 65535 arquivos");
            return;
        }

        Protocol.sendResponse(output, Protocol.GET_FILES_LIST, Protocol.SUCCESS);
        output.writeShort(names.size());
        for (String name : names) {
            byte[] bytes = name.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            output.writeByte(bytes.length);
            output.write(bytes);
        }
        log(Protocol.GET_FILES_LIST, Protocol.SUCCESS, names.size() + " arquivo(s)");
    }

    /**
     * Comando GETFILE: manda um arquivo pro cliente. A resposta e o cabecalho + 4
     * bytes com o tamanho + o conteudo byte a byte. Responde ERROR se o nome for
     * invalido, o arquivo nao existir, estiver vazio ou passar do limite de 4 GB.
     *
     * @param filename nome do arquivo pedido
     * @param output   stream pra escrever a resposta e o conteudo
     * @throws IOException se der erro ao ler o arquivo ou escrever no socket
     *                     (inclusive se o arquivo mudar durante o download)
     */
    private void getFile(String filename, DataOutputStream output) throws IOException {
        if (!Protocol.validFilename(filename)) {
            reply(output, Protocol.GET_FILE, Protocol.ERROR, filename);
            return;
        }
        Path file = storage.resolve(filename);
        try {
            if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                reply(output, Protocol.GET_FILE, Protocol.ERROR, filename);
                return;
            }
            long size = Files.size(file);
            if (size == 0 || size > Protocol.MAX_FILE_SIZE) {
                reply(output, Protocol.GET_FILE, Protocol.ERROR, filename);
                return;
            }
            try (InputStream data = new BufferedInputStream(Files.newInputStream(file))) {
                Protocol.sendResponse(output, Protocol.GET_FILE, Protocol.SUCCESS);
                output.writeInt((int) size);
                for (long byteIndex = 0; byteIndex < size; byteIndex++) {
                    int byteValue = data.read();
                    if (byteValue == -1) {
                        throw new EOFException("Arquivo alterado durante o download");
                    }
                    output.writeByte(byteValue);
                }
            }
            log(Protocol.GET_FILE, Protocol.SUCCESS, filename);
        } catch (IOException e) {
            log(Protocol.GET_FILE, Protocol.ERROR, filename + ": " + e.getMessage());
            throw e;
        }
    }

    /**
     * Le e joga fora uma quantidade de bytes. Serve pra "consumir" o arquivo que
     * o cliente ja esta mandando quando o servidor decide recusar o ADDFILE, pra
     * nao atrapalhar a leitura da proxima requisicao.
     *
     * @param input stream de onde vem os bytes
     * @param size  quantidade de bytes a descartar
     * @throws IOException se a conexao cair antes de descartar tudo
     */
    private void discardBytes(DataInputStream input, long size) throws IOException {
        for (long byteIndex = 0; byteIndex < size; byteIndex++) {
            input.readUnsignedByte();
        }
    }

    /**
     * Envia so o cabecalho de resposta (tipo, comando e status) e registra no log.
     *
     * @param output  stream pra escrever a resposta
     * @param command codigo do comando respondido
     * @param status  Protocol.SUCCESS ou Protocol.ERROR
     * @param detail  texto curto pro log (normalmente o nome do arquivo)
     * @throws IOException se der erro ao escrever no socket
     */
    private void reply(DataOutputStream output, int command, int status, String detail) throws IOException {
        Protocol.sendResponse(output, command, status);
        log(command, status, detail);
    }

    /**
     * Registra uma linha no log com o endereco do cliente, o comando, o status e
     * um detalhe.
     *
     * @param command codigo do comando executado
     * @param status  Protocol.SUCCESS ou Protocol.ERROR
     * @param detail  informacao extra (nome do arquivo, quantidade, mensagem de erro)
     */
    private void log(int command, int status, String detail) {
        logger.info(socket.getRemoteSocketAddress() + " comando=" + command
                + " status=" + (status == Protocol.SUCCESS ? "SUCCESS" : "ERROR")
                + " detalhe=" + detail);
    }
}
