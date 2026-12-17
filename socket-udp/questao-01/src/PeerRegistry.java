/*
 * Arquivo: PeerRegistry.java
 * Descricao: servidor TCP de registro (lista de peers) do chat P2P da questao 1.
 *            Cada cliente se registra com "JOIN apelido porta", e o servidor
 *            manda a lista de quem esta online (apelido, IP e porta UDP) pra
 *            todo mundo sempre que alguem entra ou sai. As mensagens do chat em
 *            si vao direto entre os clientes por UDP, nao passam por aqui.
 * Autor: Pedro Conrado
 * Data de criacao: 05/10/2026
 * Atualizacoes: 07/10/2026
 */

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

/**
 * PeerRegistry: guarda quem esta conectado e avisa todo mundo das mudancas. A
 * conexao TCP aberta e o que indica que o cliente esta presente; quando ela
 * fecha, o cliente sai da lista.
 */
public class PeerRegistry {
    // mantem a lista de clientes conectados, indexada pelo apelido
    private static final Map<String, Client> clients = new HashMap<>();

    /**
     * Client: dados de um cliente registrado (conexao TCP, canal de escrita, IP e
     * porta UDP onde ele recebe mensagens do chat).
     */
    private record Client(Socket socket, PrintWriter output, String host, int port) {
    }

    /**
     * Metodo principal. Abre o ServerSocket e cria uma thread pra cada cliente
     * que conecta.
     *
     * @param args argumentos da linha de comando; args[0] (opcional) e a porta TCP,
     *             se nao vier usa 9002
     * @throws IOException se nao conseguir abrir a porta
     */
    public static void main(String[] args) throws IOException {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : 9002;
        try (ServerSocket server = new ServerSocket(port)) {
            System.out.println("Lista de peers TCP na porta " + port);
            while (true) {
                Socket socket = server.accept();
                new Thread(() -> serve(socket)).start();
            }
        }
    }

    /**
     * Atende um cliente do comeco ao fim: le o "JOIN apelido(base64) portaUDP",
     * valida o apelido (1 a 64 bytes UTF-8, nao vazio, sem repetir) e a porta,
     * registra e manda a lista atualizada pra todos. Depois fica esperando a
     * conexao fechar; ao fechar, remove o cliente e avisa os outros de novo.
     *
     * @param socket conexao TCP com o cliente que acabou de chegar
     */
    private static void serve(Socket socket) {
        String nickname = null;
        try (socket;
                BufferedReader input = new BufferedReader(
                        new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
                PrintWriter output = new PrintWriter(socket.getOutputStream(), true, StandardCharsets.UTF_8)) {
            String line = input.readLine();
            if (line == null)
                return;
            String[] parts = line.split(" ", -1);
            if (parts.length != 3 || !parts[0].equals("JOIN")) {
                output.println("ERROR registro invalido");
                return;
            }
            byte[] nameBytes = Base64.getDecoder().decode(parts[1]);
            nickname = new String(nameBytes, StandardCharsets.UTF_8);
            int udpPort = Integer.parseInt(parts[2]);
            if (nameBytes.length < 1 || nameBytes.length > 64 || nickname.isBlank()
                    || !java.util.Arrays.equals(nameBytes, nickname.getBytes(StandardCharsets.UTF_8))
                    || udpPort < 1 || udpPort > 65535) {
                output.println("ERROR apelido ou porta invalida");
                return;
            }
            synchronized (clients) {
                if (clients.containsKey(nickname)) {
                    output.println("ERROR apelido em uso");
                    return;
                }
                clients.put(nickname, new Client(socket, output, socket.getInetAddress().getHostAddress(), udpPort));
                output.println("OK");
                broadcast();
            }
            while (input.readLine() != null) {
                /* conexão aberta indica presença */ }
        } catch (IllegalArgumentException | IOException e) {
            System.err.println("Cliente desconectado: " + e.getMessage());
        } finally {
            if (nickname != null) {
                synchronized (clients) {
                    Client current = clients.get(nickname);
                    if (current != null && current.socket() == socket) {
                        clients.remove(nickname);
                        broadcast();
                    }
                }
            }
        }
    }

    /**
     * Manda pra cada cliente registrado a lista completa de peers: uma linha
     * "PEERS n" e depois n linhas "PEER apelido(base64) ip portaUDP". Quem chama
     * precisa estar com o lock de "clients" (synchronized).
     */
    private static void broadcast() {
        for (Client client : clients.values()) {
            client.output().println("PEERS " + clients.size());
            for (Map.Entry<String, Client> entry : clients.entrySet()) {
                Client peer = entry.getValue();
                String name = Base64.getEncoder().encodeToString(entry.getKey().getBytes(StandardCharsets.UTF_8));
                client.output().println("PEER " + name + " " + peer.host() + " " + peer.port());
            }
        }
    }
}
