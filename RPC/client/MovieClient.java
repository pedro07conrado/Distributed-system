/*
   Descricao: cliente de terminal (Java) do gerenciamento de filmes. Mostra um
              menu, pergunta os dados campo a campo, faz a chamada remota gRPC
              pro servidor Python e mostra a resposta ou o erro devolvido.
              Uso: java -jar target/filmes-client.jar [host] [porta]
   Autor: Pedro Conrado
   Data de criacao: 06/11/2026
   Ultima atualizacao: 08/11/2026
*/

import filmes.Filter;
import filmes.Movie;
import filmes.MovieId;
import filmes.MovieReply;
import filmes.MovieServiceGrpc;
import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import io.grpc.Status;
import io.grpc.StatusRuntimeException;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Scanner;
import java.util.concurrent.TimeUnit;

public class MovieClient {

    private static final String MENU = """

        ========= Filmes Mflix (gRPC) =========
        1 - Cadastrar filme
        2 - Buscar filme por codigo
        3 - Atualizar filme
        4 - Excluir filme
        5 - Listar filmes por ator
        6 - Listar filmes por categoria
        0 - Sair
        =======================================""";

    private static final Scanner keyboard = new Scanner(System.in);

    /*
       Conecta no servidor e repete menu -> chamada remota -> resposta ate
       escolher 0.
       Entrada: args[0] = host (padrao 127.0.0.1), args[1] = porta (padrao 50051).
       Saida: nenhuma.
    */
    public static void main(String[] args) throws InterruptedException {
        String host = args.length > 0 ? args[0] : "127.0.0.1";
        int port = args.length > 1 ? Integer.parseInt(args[1]) : 50051;
        ManagedChannel channel = ManagedChannelBuilder.forAddress(host, port).usePlaintext().build();
        MovieServiceGrpc.MovieServiceBlockingStub stub = MovieServiceGrpc.newBlockingStub(channel);
        System.out.println("Cliente usando o servidor gRPC " + host + ":" + port);

        try {
            while (true) {
                System.out.println(MENU);
                String option = ask("Opcao: ");
                if (option.equals("0")) {
                    break;
                }
                try {
                    callServer(stub, option);
                } catch (StatusRuntimeException error) {
                    printError(error);
                }
            }
        } catch (NoSuchElementException endOfInput) {
            /* o teclado foi fechado (Ctrl+C ou fim da entrada) */
        }
        channel.shutdown().awaitTermination(3, TimeUnit.SECONDS);
        System.out.println("Ate mais!");
    }

    /*
       Faz a chamada remota da opcao escolhida e mostra a resposta.
       Entrada: stub = objeto gerado pelo gRPC que faz as chamadas; option = opcao do menu.
       Saida: nenhuma. Se o servidor devolver erro, lanca StatusRuntimeException.
    */
    private static void callServer(MovieServiceGrpc.MovieServiceBlockingStub stub, String option) {
        switch (option) {
            case "1" -> printReply(stub.createMovie(askMovie(false)), false);
            case "2" -> printReply(stub.getMovie(askId()), false);
            case "3" -> {
                String id = ask("Codigo do filme: ");
                Movie movie = askMovie(true).toBuilder().setId(id).build();
                printReply(stub.updateMovie(movie), false);
            }
            case "4" -> printReply(stub.deleteMovie(askId()), false);
            case "5" -> printReply(stub.listByActor(askFilter("Nome do ator (completo): ")), true);
            case "6" -> printReply(stub.listByGenre(askFilter("Categoria (ex: Drama, Comedy, Action): ")), true);
            default -> System.out.println("Opcao invalida. Escolha de 0 a 6.");
        }
    }

    /*
       Mostra a pergunta e le uma linha do teclado.
       Entrada: question = texto da pergunta.
       Saida: texto digitado, sem espacos nas pontas.
    */
    private static String ask(String question) {
        System.out.print(question);
        return keyboard.nextLine().trim();
    }

    /*
       Pergunta um numero inteiro. Em branco vale 0 (campo nao preenchido).
       Entrada: question = texto da pergunta.
       Saida: numero digitado, ou 0 se ficar em branco.
    */
    private static int askNumber(String question) {
        while (true) {
            String text = ask(question);
            if (text.isEmpty()) {
                return 0;
            }
            if (text.matches("\\d{1,9}")) {
                return Integer.parseInt(text);
            }
            System.out.println("Digite um numero inteiro (ou deixe em branco).");
        }
    }

    /*
       Pergunta uma lista separada por virgula (ex: "Drama, Comedy").
       Entrada: question = texto da pergunta.
       Saida: itens digitados, sem espacos e sem itens vazios.
    */
    private static List<String> askList(String question) {
        List<String> items = new ArrayList<>();
        for (String item : ask(question).split(",")) {
            if (!item.isBlank()) {
                items.add(item.trim());
            }
        }
        return items;
    }

    /*
       Pergunta o codigo do filme.
       Entrada: nenhuma.
       Saida: MovieId com o codigo digitado.
    */
    private static MovieId askId() {
        return MovieId.newBuilder().setId(ask("Codigo do filme: ")).build();
    }

    /*
       Pergunta o nome do ator ou da categoria.
       Entrada: question = texto da pergunta.
       Saida: Filter com o valor digitado.
    */
    private static Filter askFilter(String question) {
        return Filter.newBuilder().setValue(ask(question)).build();
    }

    /*
       Pergunta os campos de um filme, um por um. No cadastro o servidor confere
       os obrigatorios; na atualizacao, campo em branco nao muda.
       Entrada: updating = true na atualizacao (so muda os textos de ajuda).
       Saida: Movie com os campos digitados.
    */
    private static Movie askMovie(boolean updating) {
        String optional = updating ? "" : " (opcional)";
        if (updating) {
            System.out.println("Deixe em branco os campos que nao quer alterar.");
        }
        return Movie.newBuilder()
            .setTitle(ask("Titulo: "))
            .setYear(askNumber("Ano: "))
            .setRuntime(askNumber("Duracao em minutos: "))
            .setPlot(ask("Sinopse: "))
            .setFullplot(ask("Sinopse completa" + optional + ": "))
            .addAllGenres(askList("Categorias (separe por virgula): "))
            .addAllCast(askList("Elenco (separe por virgula): "))
            .addAllDirectors(askList("Diretores (separe por virgula): "))
            .addAllCountries(askList("Paises (separe por virgula): "))
            .setRated(ask("Classificacao, ex: PG-13" + optional + ": "))
            .setReleased(ask("Data de lancamento AAAA-MM-DD" + optional + ": "))
            .setType(ask("Tipo (movie ou series): "))
            .build();
    }

    /*
       Mostra a resposta do servidor.
       Entrada: reply = resposta da chamada; asList = true nas listagens (uma
                linha por filme), false pra mostrar todos os campos do filme.
       Saida: nenhuma.
    */
    private static void printReply(MovieReply reply, boolean asList) {
        System.out.println("\n" + reply.getMessage());
        for (Movie movie : reply.getMoviesList()) {
            if (asList) {
                System.out.println(movie.getId() + " | " + movie.getTitle() + " (" + movie.getYear() + ")");
            } else {
                printMovie(movie);
            }
        }
    }

    /*
       Mostra os campos preenchidos de um filme.
       Entrada: movie = filme recebido do servidor.
       Saida: nenhuma.
    */
    private static void printMovie(Movie movie) {
        System.out.println();
        printField("Codigo", movie.getId());
        printField("Titulo", movie.getTitle());
        printField("Ano", movie.getYear() > 0 ? String.valueOf(movie.getYear()) : "");
        printField("Duracao", movie.getRuntime() > 0 ? movie.getRuntime() + " min" : "");
        printField("Categorias", String.join(", ", movie.getGenresList()));
        printField("Elenco", String.join(", ", movie.getCastList()));
        printField("Diretores", String.join(", ", movie.getDirectorsList()));
        printField("Paises", String.join(", ", movie.getCountriesList()));
        printField("Classificacao", movie.getRated());
        printField("Lancamento", movie.getReleased());
        printField("Tipo", movie.getType());
        printField("Sinopse", movie.getPlot());
        printField("Sinopse completa", movie.getFullplot());
        printField("Atualizado em", movie.getLastupdated());
    }

    /*
       Mostra uma linha "nome: valor", se o valor estiver preenchido.
       Entrada: label = nome do campo; value = valor do campo.
       Saida: nenhuma.
    */
    private static void printField(String label, String value) {
        if (!value.isEmpty()) {
            System.out.printf("%-17s: %s%n", label, value);
        }
    }

    /*
       Mostra o erro devolvido pelo servidor (status gRPC + mensagem).
       Entrada: error = erro da chamada remota.
       Saida: nenhuma.
    */
    private static void printError(StatusRuntimeException error) {
        Status status = error.getStatus();
        String message = status.getDescription();
        if (status.getCode() == Status.Code.UNAVAILABLE) {
            message = "Nao foi possivel falar com o servidor. Ele esta rodando?";
        }
        System.out.println("\nErro [" + status.getCode() + "]: " + message);
    }
}
