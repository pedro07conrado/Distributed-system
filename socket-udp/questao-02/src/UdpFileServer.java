/*
 * Arquivo: UdpFileServer.java
 * Descricao: servidor UDP de upload de arquivos (questao 2). Segue o protocolo da
 *            atividade: o cliente manda Request (0x01), Header (0x03) com nome e
 *            tamanho, varios Data (0x04) de ate 1024 bytes e por fim um Checksum
 *            (0x05) com o SHA-1. O servidor confirma Request/Header/Data com ACK
 *            (0x06) e responde o Checksum com Response (0x02) SUCCESS ou ERROR.
 *            So guarda o arquivo na pasta server-data se o SHA-1 conferir.
 * Autor: Pedro Conrado
 * Data de criacao: 07/10/2026
 * Atualizacoes: 12/10/2026
 */

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.SocketAddress;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

/**
 * UdpFileServer: recebe uploads de varios clientes ao mesmo tempo num unico
 * socket UDP. Cada upload e identificado pelo endereco (IP:porta) de quem envia,
 * e fica guardado em "uploads" ate terminar ou ficar parado por muito tempo.
 * Todos os numeros de varios bytes estao em big endian.
 */
public class UdpFileServer {
    // Tipos de mensagem do protocolo.
    private static final int TYPE_REQUEST = 0x01;
    private static final int TYPE_RESPONSE = 0x02;
    private static final int TYPE_HEADER = 0x03;
    private static final int TYPE_DATA = 0x04;
    private static final int TYPE_CHECKSUM = 0x05;
    private static final int TYPE_ACK = 0x06;

    private static final int COMMAND_ADD_FILE = 0x01;
    private static final int STATUS_SUCCESS = 0x01;
    private static final int STATUS_ERROR = 0x02;

    private static final int NO_RESULT_YET = 0;
    private static final long REQUEST_AND_HEADER_SEQUENCE = 0;
    private static final long FIRST_DATA_SEQUENCE = 1;
    private static final int MAX_PAYLOAD_SIZE = 1024;
    private static final int HASH_SIZE = 20;
    /** Maior datagrama valido: Data = tipo(1) + sequencia(4) + tamanho(2) + dados(1024). */
    private static final int MAX_PACKET_SIZE = 1 + 4 + 2 + MAX_PAYLOAD_SIZE;

    private static final long IDLE_TIMEOUT_MS = 15_000;
    private static final long FINISHED_LINGER_MS = 5_000;

    private static final Map<SocketAddress, Upload> uploads = new HashMap<>();
    private static Path storageDirectory;

    /**
     * Upload: estado do envio de um cliente. Os dados vao pra um arquivo
     * temporario e so ganham o nome final depois que o SHA-1 conferir.
     */
    private static class Upload {
        boolean headerReceived;
        int result = NO_RESULT_YET;
        String fileName;
        long expectedSize;
        long receivedSize;
        long nextSequence = FIRST_DATA_SEQUENCE;
        Path temporaryFile;
        Path targetFile;
        OutputStream temporaryOutput;
        MessageDigest sha1Digest;
        Instant startedAt = Instant.now();
        long lastSeenMillis = System.currentTimeMillis();

        /**
         * Cria o arquivo temporario (nome unico, pra dois clientes com o mesmo
         * nome de arquivo nao se atrapalharem) e zera o calculo do SHA-1.
         *
         * @param directory pasta onde o arquivo vai ser guardado
         * @param name      nome final do arquivo
         * @param size      tamanho total anunciado no Header
         * @throws IOException se nao conseguir criar o arquivo temporario
         */
        void open(Path directory, String name, long size) throws IOException {
            temporaryFile = Files.createTempFile(directory, ".upload-", ".part");
            temporaryOutput = new BufferedOutputStream(Files.newOutputStream(temporaryFile));
            try {
                sha1Digest = MessageDigest.getInstance("SHA-1");
            } catch (NoSuchAlgorithmException e) {
                throw new IllegalStateException(e);
            }
            targetFile = directory.resolve(name);
            fileName = name;
            expectedSize = size;
            headerReceived = true;
        }

        /**
         * Cancela o upload: fecha e apaga o arquivo temporario (se existir). Pode
         * ser chamado mais de uma vez sem problema.
         */
        void discard() {
            try {
                if (temporaryOutput != null) {
                    temporaryOutput.close();
                }
                if (temporaryFile != null) {
                    Files.deleteIfExists(temporaryFile);
                }
            } catch (IOException ignored) {
                // limpeza "melhor esforco": se falhar, nao tem o que fazer
            }
            temporaryFile = null;
        }
    }

    /**
     * Metodo principal. Cria a pasta server-data, abre o socket UDP e fica em
     * laco recebendo pacotes. Pacote com problema so gera uma mensagem de erro,
     * nao derruba o servidor. A cada volta tambem limpa os uploads abandonados.
     *
     * @param args argumentos da linha de comando; args[0] (opcional) e a porta UDP,
     *             se nao vier usa 9003
     * @throws IOException se nao conseguir criar a pasta ou abrir a porta
     */
    public static void main(String[] args) throws IOException {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : 9003;
        storageDirectory = Path.of("server-data").toAbsolutePath();
        Files.createDirectories(storageDirectory);
        try (DatagramSocket socket = new DatagramSocket(port)) {
            socket.setSoTimeout(1000);
            System.out.println("Upload UDP na porta " + port + "; destino: " + storageDirectory);
            byte[] buffer = new byte[MAX_PACKET_SIZE + 1];
            while (true) {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                try {
                    socket.receive(packet);
                    handlePacket(socket, packet);
                } catch (SocketTimeoutException e) {
                    // nenhum pacote chegou nesse segundo; so segue pra limpeza
                } catch (Exception e) {
                    System.err.println("Pacote rejeitado de " + packet.getSocketAddress() + ": " + e.getMessage());
                }
                removeExpiredUploads();
            }
        }
    }

    /**
     * Descobre o tipo do pacote e chama o tratamento certo. Pacote malformado
     * (tamanho que nao fecha com o tipo) e ignorado em silencio.
     *
     * @param socket socket UDP usado pra responder
     * @param packet datagrama que acabou de chegar
     * @throws IOException se der erro ao gravar o arquivo ou enviar a resposta
     */
    private static void handlePacket(DatagramSocket socket, DatagramPacket packet) throws IOException {
        byte[] bytes = Arrays.copyOfRange(packet.getData(), packet.getOffset(), packet.getOffset() + packet.getLength());
        if (bytes.length < 1) return;
        ByteBuffer reader = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN);
        int type = Byte.toUnsignedInt(reader.get());
        SocketAddress sender = packet.getSocketAddress();

        Upload upload = uploads.get(sender);
        if (upload != null) {
            upload.lastSeenMillis = System.currentTimeMillis();
        }

        switch (type) {
            case TYPE_REQUEST -> {
                if (bytes.length == 2 && Byte.toUnsignedInt(reader.get()) == COMMAND_ADD_FILE) {
                    handleRequest(socket, sender);
                }
            }
            case TYPE_HEADER -> handleHeader(socket, sender, reader, bytes.length);
            case TYPE_DATA -> handleData(socket, sender, reader, bytes.length);
            case TYPE_CHECKSUM -> {
                if (bytes.length == 1 + HASH_SIZE) {
                    byte[] receivedHash = new byte[HASH_SIZE];
                    reader.get(receivedHash);
                    handleChecksum(socket, sender, receivedHash);
                }
            }
            default -> { }
        }
    }

    /**
     * Request: comeca um upload novo e responde ACK(0). Se for um Request repetido
     * (o ACK se perdeu) e o upload ainda nao passou do Request, mantem o mesmo
     * upload. Em qualquer outro caso o cliente recomecou, entao o antigo e descartado.
     *
     * @param socket socket UDP usado pra responder
     * @param sender endereco do cliente
     * @throws IOException se der erro ao enviar o ACK
     */
    private static void handleRequest(DatagramSocket socket, SocketAddress sender) throws IOException {
        Upload current = uploads.get(sender);
        if (current == null || current.headerReceived || current.result != NO_RESULT_YET) {
            if (current != null) {
                current.discard();
            }
            uploads.put(sender, new Upload());
        }
        sendAck(socket, sender, REQUEST_AND_HEADER_SEQUENCE);
    }

    /**
     * Header: tipo(1) tam. nome(1) tam. arquivo(8) nome. Valida o nome, abre o
     * arquivo temporario e responde ACK(0). Header repetido igual ao primeiro
     * so recebe o ACK de novo; Header diferente cancela o upload.
     *
     * @param socket        socket UDP usado pra responder
     * @param sender        endereco do cliente
     * @param reader        buffer do pacote, ja depois do byte de tipo
     * @param packetLength  tamanho total do pacote recebido, em bytes
     * @throws IOException se der erro ao criar o arquivo ou enviar a resposta
     */
    private static void handleHeader(DatagramSocket socket, SocketAddress sender, ByteBuffer reader, int packetLength) throws IOException {
        if (packetLength < 10) return;
        int nameSize = Byte.toUnsignedInt(reader.get());
        long fileSize = reader.getLong();
        if (nameSize == 0 || packetLength != 10 + nameSize || fileSize < 0) return;
        byte[] rawName = new byte[nameSize];
        reader.get(rawName);
        String name = new String(rawName, StandardCharsets.UTF_8);

        Upload upload = uploads.get(sender);
        if (upload == null) {
            sendResponse(socket, sender, STATUS_ERROR);
            return;
        }
        if (upload.result != NO_RESULT_YET) return;
        if (upload.headerReceived) {
            if (name.equals(upload.fileName) && fileSize == upload.expectedSize) {
                sendAck(socket, sender, REQUEST_AND_HEADER_SEQUENCE);
            } else {
                rejectUpload(socket, sender, upload, "Header conflitante");
            }
            return;
        }
        if (!isSafeFileName(name, rawName)) {
            rejectUpload(socket, sender, upload, "nome de arquivo inseguro: " + name);
            return;
        }
        try {
            upload.open(storageDirectory, name, fileSize);
        } catch (IOException e) {
            rejectUpload(socket, sender, upload, "nao foi possivel criar o arquivo: " + e.getMessage());
            return;
        }
        System.out.printf("INICIO %s origem=%s nome=%s tamanho=%d%n", Instant.now(), sender, name, fileSize);
        sendAck(socket, sender, REQUEST_AND_HEADER_SEQUENCE);
    }

    /**
     * Data: tipo(1) sequencia(4) tam. dados(2) dados. Se for a sequencia esperada,
     * grava, atualiza o SHA-1 e responde ACK(sequencia). Se for uma sequencia que
     * ja foi gravada (o ACK se perdeu), so responde o ACK de novo. Se estiver
     * na frente do esperado, ignora e o cliente reenvia o que faltou.
     *
     * @param socket       socket UDP usado pra responder
     * @param sender       endereco do cliente
     * @param reader       buffer do pacote, ja depois do byte de tipo
     * @param packetLength tamanho total do pacote recebido, em bytes
     * @throws IOException se der erro ao enviar a resposta
     */
    private static void handleData(DatagramSocket socket, SocketAddress sender, ByteBuffer reader, int packetLength) throws IOException {
        if (packetLength < 8) return;
        long sequence = Integer.toUnsignedLong(reader.getInt());
        int payloadSize = Short.toUnsignedInt(reader.getShort());
        if (payloadSize < 1 || payloadSize > MAX_PAYLOAD_SIZE || packetLength != 7 + payloadSize) return;
        byte[] payload = new byte[payloadSize];
        reader.get(payload);

        Upload upload = uploads.get(sender);
        if (upload == null) {
            sendResponse(socket, sender, STATUS_ERROR);
            return;
        }
        if (!upload.headerReceived || upload.result != NO_RESULT_YET) return;

        if (sequence == upload.nextSequence) {
            if (upload.receivedSize + payloadSize > upload.expectedSize) {
                rejectUpload(socket, sender, upload, "mais dados do que o anunciado");
                return;
            }
            try {
                upload.temporaryOutput.write(payload);
            } catch (IOException e) {
                rejectUpload(socket, sender, upload, "falha ao gravar: " + e.getMessage());
                return;
            }
            upload.sha1Digest.update(payload);
            upload.receivedSize += payloadSize;
            upload.nextSequence++;
            sendAck(socket, sender, sequence);
        } else if (sequence >= FIRST_DATA_SEQUENCE && sequence < upload.nextSequence) {
            sendAck(socket, sender, sequence);
        }
    }

    /**
     * Checksum: tipo(1) sha1(20). Fecha o arquivo, compara o SHA-1 calculado
     * aqui com o que o cliente mandou e responde Response SUCCESS ou ERROR.
     * Checksum repetido recebe a mesma resposta de antes.
     *
     * @param socket       socket UDP usado pra responder
     * @param sender       endereco do cliente
     * @param receivedHash SHA-1 (20 bytes) enviado pelo cliente
     * @throws IOException se der erro ao enviar a resposta
     */
    private static void handleChecksum(DatagramSocket socket, SocketAddress sender, byte[] receivedHash) throws IOException {
        Upload upload = uploads.get(sender);
        if (upload == null || (!upload.headerReceived && upload.result == NO_RESULT_YET)) {
            sendResponse(socket, sender, STATUS_ERROR);
            return;
        }
        if (upload.result == NO_RESULT_YET) {
            finishUpload(sender, upload, receivedHash);
        }
        sendResponse(socket, sender, upload.result);
    }

    /**
     * Fecha o arquivo temporario e compara os SHA-1. So um arquivo completo e com
     * hash igual ganha o nome final (substituindo um arquivo que ja existia com
     * esse nome). Qualquer outra coisa e apagada, entao nunca aparece arquivo
     * corrompido na pasta de destino.
     *
     * @param sender       endereco do cliente (so pro log)
     * @param upload       upload que esta sendo finalizado
     * @param expectedHash SHA-1 enviado pelo cliente
     */
    private static void finishUpload(SocketAddress sender, Upload upload, byte[] expectedHash) {
        boolean verified = false;
        try {
            upload.temporaryOutput.close();
            byte[] actualHash = upload.sha1Digest.digest();
            if (upload.receivedSize == upload.expectedSize && MessageDigest.isEqual(actualHash, expectedHash)) {
                Files.move(upload.temporaryFile, upload.targetFile, StandardCopyOption.REPLACE_EXISTING);
                upload.temporaryFile = null;
                verified = true;
            }
        } catch (IOException e) {
            System.err.println("Nao foi possivel guardar " + upload.fileName + ": " + e.getMessage());
        }
        if (!verified) {
            upload.discard();
        }
        upload.result = verified ? STATUS_SUCCESS : STATUS_ERROR;
        System.out.printf("FIM %s origem=%s nome=%s tamanho=%d inicio=%s status=%s%n",
                Instant.now(), sender, upload.fileName, upload.expectedSize, upload.startedAt,
                verified ? "OK" : "ERRO SHA-1/arquivo");
    }

    /**
     * Diz se o nome de arquivo e aceitavel: UTF-8 bem formado, diferente de "." e
     * "..", sem barras e sem caracteres de controle. Evita que o cliente grave
     * fora da pasta de destino.
     *
     * @param name nome ja decodificado
     * @param rawName bytes originais do nome (pra checar se o UTF-8 era valido)
     * @return true se o nome puder ser usado; false caso contrario
     */
    private static boolean isSafeFileName(String name, byte[] rawName) {
        return Arrays.equals(rawName, name.getBytes(StandardCharsets.UTF_8)) && !name.equals(".") && !name.equals("..")
                && !name.contains("/") && !name.contains("\\") && name.chars().noneMatch(c -> c < 32 || c == 127);
    }

    /**
     * Cancela um upload com problema, avisa o cliente com Response ERROR e
     * escreve o motivo no log do servidor.
     *
     * @param socket socket UDP usado pra responder
     * @param sender endereco do cliente
     * @param upload upload que vai ser cancelado
     * @param reason motivo (so pro log)
     * @throws IOException se der erro ao enviar a resposta
     */
    private static void rejectUpload(DatagramSocket socket, SocketAddress sender, Upload upload, String reason) throws IOException {
        upload.discard();
        uploads.remove(sender);
        sendResponse(socket, sender, STATUS_ERROR);
        System.err.println("Upload de " + sender + " rejeitado: " + reason);
    }

    /**
     * Envia um ACK de 5 bytes: tipo(1) sequencia(4).
     *
     * @param socket   socket UDP de saida
     * @param to       endereco de destino
     * @param sequence sequencia confirmada (0 pra Request/Header, ou o numero do Data)
     * @throws IOException se der erro ao enviar o datagrama
     */
    private static void sendAck(DatagramSocket socket, SocketAddress to, long sequence) throws IOException {
        ByteBuffer message = ByteBuffer.allocate(5).order(ByteOrder.BIG_ENDIAN);
        message.put((byte) TYPE_ACK).putInt((int) sequence);
        socket.send(new DatagramPacket(message.array(), message.capacity(), to));
    }

    /**
     * Envia uma Response de 2 bytes: tipo(1) status(1).
     *
     * @param socket socket UDP de saida
     * @param to     endereco de destino
     * @param status STATUS_SUCCESS (1) ou STATUS_ERROR (2)
     * @throws IOException se der erro ao enviar o datagrama
     */
    private static void sendResponse(DatagramSocket socket, SocketAddress to, int status) throws IOException {
        byte[] message = {(byte) TYPE_RESPONSE, (byte) status};
        socket.send(new DatagramPacket(message, message.length, to));
    }

    /**
     * Apaga os uploads parados ha mais de 15 s (e seus arquivos temporarios) e
     * esquece os uploads ja concluidos depois de 5 s.
     */
    private static void removeExpiredUploads() {
        long now = System.currentTimeMillis();
        uploads.values().removeIf(upload -> {
            long idleMillis = now - upload.lastSeenMillis;
            boolean expired = idleMillis > (upload.result != NO_RESULT_YET ? FINISHED_LINGER_MS : IDLE_TIMEOUT_MS);
            if (expired) {
                upload.discard();
            }
            return expired;
        });
    }
}
