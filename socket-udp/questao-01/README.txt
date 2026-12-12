==============================================================================
 SOCKET UDP - QUESTAO 1: chat P2P por UDP
 Autor: Pedro Conrado
 Data de criacao: 05/10/2026
 Ultima atualizacao: 12/10/2026
==============================================================================

O QUE E
-------
Chat peer-to-peer: as mensagens vao direto de um cliente pro outro por UDP,
sem passar por servidor. Tem 4 tipos de mensagem:
  1 - mensagem normal
  2 - emoji
  3 - URL (o cliente valida antes de enviar; URL invalida nao e enviada)
  4 - ECHO (testa se o outro esta ativo: quem recebe devolve o mesmo pacote;
      se nao voltar em 10 s, aparece "usuario inativo")

Formato do datagrama (tamanhos em bytes, textos em UTF-8):
  tipo (1) | tamanho do apelido (1, de 1 a 64) | apelido | tamanho da mensagem (1, de 0 a 255) | mensagem
Pacote com tipo invalido ou tamanhos que nao fecham e descartado.

Pra vc nao precisar digitar IP e porta de todo mundo, tem tambem um servidor
TCP OPCIONAL (PeerRegistry) que so guarda a lista de quem esta online e avisa
todo mundo quando alguem entra ou sai. As mensagens do chat nao passam por ele.
Sem ele, vc cadastra o outro peer na mao com /add.

Comandos do cliente (pode digitar em maiusculas ou minusculas):
  /add apelido host porta   cadastra um peer na mao
  /peers                    mostra os peers conhecidos
  /to apelido texto         mensagem normal
  /emoji apelido emoji      emoji
  /url apelido URL          URL
  /echo apelido             ECHO
  /quit                     sai

REQUISITOS
----------
- Java 17 ou superior (JDK), pro servidor de registro (opcional)
- Node.js 18 ou superior, pro cliente

COMO COMPILAR
-------------
Abra um terminal nesta pasta (socket-udp/questao-01) e rode:

  Windows (PowerShell):
    New-Item -ItemType Directory -Force out | Out-Null
    javac -encoding UTF-8 -d out src/PeerRegistry.java

  Linux/Mac:
    mkdir -p out
    javac -encoding UTF-8 -d out src/PeerRegistry.java

O cliente e JavaScript, entao nao precisa compilar.

COMO EXECUTAR
-------------
Uso do cliente: node client/client.js apelido portaUDP [hostRegistro portaRegistro]
Cada cliente precisa da sua propria porta UDP.

Opcao A - sem servidor (P2P puro):
  Terminal 1:  node client/client.js alice 9101
               /add bob 127.0.0.1 9102
  Terminal 2:  node client/client.js bob 9102
               /add alice 127.0.0.1 9101

Opcao B - com a lista de online:
  Terminal 1:  java -cp out PeerRegistry          (porta TCP padrao 9002)
  Terminal 2:  node client/client.js alice 9101 localhost 9002
  Terminal 3:  node client/client.js bob 9102 localhost 9002

Em maquinas diferentes, use o IP de cada maquina no lugar de 127.0.0.1 /
localhost e libere as portas UDP no firewall.

BIBLIOTECAS USADAS
------------------
So bibliotecas padrao, nada pra instalar.
- Java: java.net (ServerSocket, Socket), java.io (leitura/escrita de linhas),
  java.util.Base64 (codificar o apelido na lista).
- Node.js: node:dgram (socket UDP), node:net (conexao TCP com o registro),
  node:crypto (texto aleatorio do ECHO) e node:readline (ler o teclado).

EXEMPLO DE USO
--------------
No terminal da alice:
  > /to bob salveee, Bob!
  [você → bob] salveee, Bob!
  > /emoji bob 😀
  > /url bob https://example.com
  > /url bob isso-nao-e-url
  URL inválida (ex.: https://exemplo.com)
  > /echo bob
  [ECHO] enviado para bob; aguardando resposta
  [ECHO] resposta de 127.0.0.1:9102: usuario ativo

No terminal do bob aparece:
  [mensagem] alice (127.0.0.1:9101): salveee, Bob!
  [emoji] alice (127.0.0.1:9101): 😀
  [URL] alice (127.0.0.1:9101): https://example.com

Se o bob fechar e a alice mandar /echo bob, depois de 10 s aparece:
  [ECHO] sem resposta de bob em 10 s: usuario inativo

TESTE AUTOMATICO
----------------
Depois de compilar, rode nesta pasta:
  node test/integration.js
Ele sobe o registro e dois clientes, troca mensagem, emoji, URL e ECHO,
confere que URL invalida nao vai, que ECHO sem resposta avisa "inativo" e que a
lista de online atualiza quando alguem sai. Demora uns 15 s por causa da espera
do ECHO.

ARQUIVOS
--------
  client/client.js        cliente do chat (UDP) + conexao opcional com o registro
  src/PeerRegistry.java   servidor TCP opcional com a lista de quem esta online
  test/integration.js     teste automatico
