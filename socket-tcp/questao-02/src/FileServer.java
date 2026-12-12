/*
 * Arquivo: FileServer.java
 * Descricao: ponto de entrada do servidor de arquivos TCP da questao 2. Cria as
 *            pastas de trabalho (server-data, .tmp e logs), configura o log em
 *            arquivo e cria uma thread (FileClientHandler) pra cada cliente.
 * Autor: Pedro Conrado
 * Data de criacao: 27/11/2026
 * Atualizacoes: 28/11/2026
 */

import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.logging.FileHandler;
import java.util.logging.Logger;
import java.util.logging.SimpleFormatter;

/**
 * FileServer: sobe o servidor de arquivos e aceita conexoes pra sempre.
 */
public class FileServer {

    /**
     * Metodo principal. Prepara as pastas e o log (logs/server.log, usando o
     * java.util.logging padrao) e entra no laco de accept(), mandando cada
     * cliente pra uma thread propria.
     *
     * @param args argumentos da linha de comando; args[0] (opcional) e a porta TCP,
     *             se nao vier usa 9001
     * @throws IOException se nao conseguir criar as pastas, abrir o log ou a porta
     */
    public static void main(String[] args) throws IOException {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : 9001;
        Path storage = Path.of("server-data").toAbsolutePath();
        Files.createDirectories(storage);
        Files.createDirectories(storage.resolve(".tmp"));
        Files.createDirectories(Path.of("logs"));

        Logger logger = Logger.getLogger("FileServer");
        FileHandler logFile = new FileHandler("logs/server.log", true);
        logFile.setEncoding("UTF-8");
        logFile.setFormatter(new SimpleFormatter());
        logger.addHandler(logFile);

        try (ServerSocket server = new ServerSocket(port)) {
            System.out.println("Servidor de arquivos ouvindo na porta " + port);
            while (true) {
                Socket socket = server.accept();
                new Thread(new FileClientHandler(socket, storage, logger)).start();
            }
        } finally {
            logFile.close();
        }
    }
}
