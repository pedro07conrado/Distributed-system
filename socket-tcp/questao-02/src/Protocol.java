/*
 * Arquivo: Protocol.java
 * Descricao: constantes do protocolo binario do servidor de arquivos (tipos de
 *            mensagem, codigos de comando e de status) e uns metodos auxiliares
 *            pra ler o nome/tamanho do arquivo, validar nome e montar a resposta.
 * Autor: Pedro Conrado
 * Data de criacao: 27/11/2026
 * Atualizacoes: 28/11/2026
 */

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Protocol: guarda os valores fixos do protocolo e funcoes de apoio usadas pelo
 * servidor. Todos os inteiros de varios bytes trafegam em big endian.
 */
public class Protocol {
    public static final int REQUEST = 1;
    public static final int RESPONSE = 2;
    public static final int ADD_FILE = 1;
    public static final int DELETE = 2;
    public static final int GET_FILES_LIST = 3;
    public static final int GET_FILE = 4;
    public static final int SUCCESS = 1;
    public static final int ERROR = 2;
    public static final long MAX_FILE_SIZE = 0xFFFFFFFFL;

    /**
     * Le o nome do arquivo da requisicao e confere se e UTF-8 valido. Se os bytes
     * nao forem UTF-8 bem formado, devolve vazio (e a validacao depois rejeita).
     *
     * @param input stream de onde vem os bytes da requisicao
     * @param size  quantidade de bytes do nome (campo Filename Size, 0 a 255)
     * @return o nome do arquivo, ou "" se o nome nao for UTF-8 valido
     * @throws IOException se a conexao cair antes de chegar todos os bytes
     */
    public static String readFilename(DataInputStream input, int size) throws IOException {
        byte[] name = new byte[size];
        input.readFully(name);
        String filename = new String(name, StandardCharsets.UTF_8);
        if (!Arrays.equals(name, filename.getBytes(StandardCharsets.UTF_8))) {
            return "";
        }
        return filename;
    }

    /**
     * Diz se o nome de arquivo e aceitavel: de 1 a 255 bytes em UTF-8, diferente
     * de "." e "..", sem barras e sem caracteres de controle. Isso impede que o
     * cliente use o nome pra sair da pasta de armazenamento.
     *
     * @param name nome do arquivo a validar
     * @return true se o nome puder ser usado; false caso contrario
     */
    public static boolean validFilename(String name) {
        int size = name.getBytes(StandardCharsets.UTF_8).length;
        return size >= 1 && size <= 255
                && !name.equals(".") && !name.equals("..")
                && !name.contains("/") && !name.contains("\\")
                && name.chars().noneMatch(c -> c < 32);
    }

    /**
     * Escreve o cabecalho de resposta de 3 bytes: tipo da mensagem (2), codigo do
     * comando e status. Nao faz flush, quem chama cuida disso.
     *
     * @param output  stream de saida pro cliente
     * @param command codigo do comando respondido (ADD_FILE, DELETE, ...)
     * @param status  SUCCESS ou ERROR
     * @throws IOException se der erro ao escrever no socket
     */
    public static void sendResponse(DataOutputStream output, int command, int status) throws IOException {
        output.writeByte(RESPONSE);
        output.writeByte(command);
        output.writeByte(status);
    }

    /**
     * Le o tamanho do arquivo (4 bytes big endian) como numero sem sinal, pra
     * suportar arquivos acima de 2 GB.
     *
     * @param input stream de onde vem os bytes da requisicao
     * @return tamanho do arquivo em bytes (0 a 4294967295)
     * @throws IOException se a conexao cair antes de chegarem os 4 bytes
     */
    public static long readFileSize(DataInputStream input) throws IOException {
        return Integer.toUnsignedLong(input.readInt());
    }
}
