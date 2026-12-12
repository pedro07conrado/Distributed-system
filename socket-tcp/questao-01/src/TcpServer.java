/*
 * Arquivo: TcpServer.java
 * Descricao: ponto de entrada do servidor TCP da questao 1. Carrega o arquivo de
 *            usuarios, abre o ServerSocket e cria uma thread nova (ClientHandler)
 *            pra cada cliente que conecta, assim vc atende varios ao mesmo tempo.
 * Autor: Pedro Conrado
 * Data de criacao: 25/11/2026
 * Atualizacoes: 27/11/2026
 */

import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;

/**
 * TcpServer: sobe o servidor e fica aceitando conexoes pra sempre.
 */
public class TcpServer {

    /**
     * Metodo principal. Le o users.properties, cria a pasta server-data (se nao
     * existir) e entra no laco de accept(), despachando cada cliente numa thread.
     *
     * @param args argumentos da linha de comando; args[0] (opcional) e a porta TCP,
     *             se nao vier usa 9000
     * @throws IOException se nao conseguir ler o users.properties ou abrir a porta
     */
    public static void main(String[] args) throws IOException {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : 9000;
        Path base = Path.of("server-data").toAbsolutePath();
        Path usersFile = Path.of("users.properties");

        Properties users = new Properties();
        try (var reader = Files.newBufferedReader(usersFile)) {
            users.load(reader);
        }

        Files.createDirectories(base);
        try (ServerSocket server = new ServerSocket(port)) {
            System.out.println("Servidor ouvindo na porta " + port);
            while (true) {
                Socket socket = server.accept();
                Thread clientThread = new Thread(new ClientHandler(socket, base, users));
                clientThread.start();
            }
        }
    }
}
