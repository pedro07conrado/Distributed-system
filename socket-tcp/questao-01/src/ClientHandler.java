/*
 * Arquivo: ClientHandler.java
 * Descricao: atende um cliente conectado no servidor TCP da questao 1. Le os
 *            comandos (CONNECT, PWD, CHDIR, GETFILES, GETDIRS, EXIT) em String UTF,
 *            guarda o estado do usuario (logado ou nao e em qual pasta ele esta)
 *            e responde cada comando com SUCCESS, ERROR ou os dados pedidos.
 * Autor: Pedro Conrado
 * Data de criacao: 25/11/2026
 * Atualizacoes: 27/11/2026, 28/11/2026
 */

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.DirectoryStream;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Properties;

/**
 * ClientHandler: uma instancia por cliente, rodando na propria thread. Cada
 * cliente tem a sua pasta raiz (home) e o seu diretorio corrente (current), e
 * nunca consegue sair da home dele.
 */
public class ClientHandler implements Runnable {
    private final Socket socket;
    private final Path base;
    private final Properties users;
    private Path home;
    private Path current;

    /**
     * Cria o atendente de um cliente.
     *
     * @param socket socket ja conectado com o cliente
     * @param base   pasta onde ficam as pastas de todos os usuarios (server-data)
     * @param users  usuarios cadastrados (nome -> hash SHA-512 da senha)
     */
    public ClientHandler(Socket socket, Path base, Properties users) {
        this.socket = socket;
        this.base = base;
        this.users = users;
    }

    /**
     * Laco principal da thread: le um comando por vez e manda pro process() ate
     * chegar um EXIT ou o cliente cair. Quando termina, fecha o socket sozinho
     * (try-with-resources).
     */
    @Override
    public void run() {
        try (socket;
             DataInputStream input = new DataInputStream(socket.getInputStream());
             DataOutputStream output = new DataOutputStream(socket.getOutputStream())) {

            while (true) {
                String request = input.readUTF();
                if (request.trim().equalsIgnoreCase("EXIT")) {
                    break;
                }
                process(request, output);
            }
        } catch (IOException e) {
            System.out.println("Cliente desconectado: " + socket.getRemoteSocketAddress());
        }
    }

    /**
     * Descobre qual comando chegou e chama o metodo certo. O nome do comando pode
     * vir em maiusculas ou minusculas (os argumentos nao mudam). Qualquer comando
     * (menos CONNECT) antes do login responde ERROR, e comando desconhecido ou
     * sem o argumento obrigatorio tambem responde ERROR.
     *
     * @param request linha de texto recebida do cliente (ex: "CHDIR docs")
     * @param output  stream pra escrever a resposta de volta pro cliente
     * @throws IOException se der erro ao escrever no socket
     */
    private void process(String request, DataOutputStream output) throws IOException {
        String[] commandAndArguments = request.trim().split(" ", 2);
        String command = commandAndArguments[0].toUpperCase();
        String arguments = commandAndArguments.length == 2 ? commandAndArguments[1].trim() : "";

        if (command.equals("CONNECT")) {
            connect(arguments, output);
        } else if (home == null) {
            output.writeUTF("ERROR");
        } else if (command.equals("PWD")) {
            output.writeUTF(pathForClient());
        } else if (command.equals("CHDIR") && !arguments.isEmpty()) {
            changeDirectory(arguments, output);
        } else if (command.equals("GETFILES")) {
            sendNames(output, false);
        } else if (command.equals("GETDIRS")) {
            sendNames(output, true);
        } else {
            output.writeUTF("ERROR");
        }
    }

    /**
     * Faz o login. Espera "usuario, hash". Confere se o nome e valido, se o
     * usuario existe e se o hash bate. Se tudo certo, cria a pasta do usuario
     * (se ainda nao existir), fixa home/current nela e responde SUCCESS.
     * Qualquer falha responde ERROR e deixa o cliente deslogado.
     *
     * @param arguments texto depois do "CONNECT " no formato "usuario, hashSHA512"
     * @param output    stream pra escrever a resposta (SUCCESS ou ERROR)
     * @throws IOException se der erro ao criar a pasta ou escrever no socket
     */
    private void connect(String arguments, DataOutputStream output) throws IOException {
        home = null;
        current = null;
        String[] parts = arguments.split(",", 2);
        if (parts.length != 2) {
            output.writeUTF("ERROR");
            return;
        }

        String username = parts[0].trim();
        String passwordHash = parts[1].trim();
        String savedHash = users.getProperty(username);
        if (!username.matches("[a-zA-Z0-9_-]+") || savedHash == null
                || !PasswordHash.matches(passwordHash, savedHash)) {
            output.writeUTF("ERROR");
            return;
        }

        Path userHome = base.resolve(username);
        Files.createDirectories(userHome);
        Path realHome = userHome.toRealPath();
        if (!realHome.startsWith(base.toRealPath())) {
            output.writeUTF("ERROR");
            return;
        }
        home = realHome;
        current = home;
        output.writeUTF("SUCCESS");
    }

    /**
     * Troca o diretorio corrente. Caminho que comeca com "/" e contado a partir
     * da home do usuario; os outros sao relativos ao diretorio atual. So aceita
     * se o destino existir, for pasta e continuar dentro da home (assim "..",
     * links simbolicos etc nao deixam o cliente fugir).
     *
     * @param path   caminho pedido pelo cliente (absoluto na home ou relativo)
     * @param output stream pra escrever SUCCESS ou ERROR
     * @throws IOException se der erro ao escrever no socket
     */
    private void changeDirectory(String path, DataOutputStream output) throws IOException {
        try {
            Path destination = path.startsWith("/")
                    ? home.resolve(path.substring(1))
                    : current.resolve(path);
            destination = destination.toRealPath();
            if (destination.startsWith(home) && Files.isDirectory(destination)) {
                current = destination;
                output.writeUTF("SUCCESS");
            } else {
                output.writeUTF("ERROR");
            }
        } catch (IOException | RuntimeException e) {
            output.writeUTF("ERROR");
        }
    }

    /**
     * Monta o caminho do diretorio corrente do jeito que o cliente enxerga: sempre
     * com "/" e relativo a home (a raiz da home aparece como "/").
     *
     * @return caminho do diretorio atual, ex: "/" ou "/documentos"
     */
    private String pathForClient() {
        String relative = home.relativize(current).toString().replace('\\', '/');
        return relative.isEmpty() ? "/" : "/" + relative;
    }

    /**
     * Lista o conteudo do diretorio corrente e manda pro cliente: primeiro a
     * quantidade de itens, depois um nome por mensagem, em ordem alfabetica.
     * Links simbolicos sao ignorados.
     *
     * @param output      stream pra escrever a resposta
     * @param directories true pra listar so as pastas (GETDIRS); false pra listar
     *                    so os arquivos (GETFILES)
     * @throws IOException se der erro ao ler a pasta ou escrever no socket
     */
    private void sendNames(DataOutputStream output, boolean directories) throws IOException {
        List<String> names = new ArrayList<>();

        try (DirectoryStream<Path> entries = Files.newDirectoryStream(current)) {
            for (Path entry : entries) {
                if (Files.isSymbolicLink(entry)) {
                    continue;
                }

                if (directories && Files.isDirectory(entry)) {
                    names.add(entry.getFileName().toString());
                } else if (!directories && Files.isRegularFile(entry)) {
                    names.add(entry.getFileName().toString());
                }
            }
        }

        Collections.sort(names);
        output.writeUTF(Integer.toString(names.size()));
        for (String name : names) {
            output.writeUTF(name);
        }
    }
}
