# Questão 2 — Upload de arquivos por UDP

## Executar

Abra um terminal na raiz do repositório (`Distributed-system`) e execute:

```powershell
cd socket-udp/questao-02
New-Item -ItemType Directory -Force out | Out-Null
javac -encoding UTF-8 -d out src/UdpFileServer.java
java -cp out UdpFileServer
```

Em outro terminal aberto na raiz do repositório:

```powershell
cd socket-udp/questao-02
node client/client.js examples/ola.txt
```

O servidor escuta na porta `9003` e salva em `server-data/`. Para trocar endereço ou porta: `java -cp out UdpFileServer 9004` e `node client/client.js arquivo.pdf 192.168.1.10 9004`. Se já existir um arquivo com o mesmo nome, ele é substituído. O cliente mostra o progresso. O servidor registra no terminal horário inicial e final, origem, nome, tamanho e resultado. Vários clientes podem transferir ao mesmo tempo.

## Protocolo binário

Todos os inteiros de mais de um byte usam **big endian**. Cada datagrama carrega exatamente uma mensagem, e o primeiro byte é o tipo. O servidor identifica cada upload pelo endereço de origem (IP:porta).

| Mensagem | Tipo | Campos (bytes) | Quem envia |
| --- | --- | --- | --- |
| Request | `0x01` | tipo `1`, comando `1` (`0x01` = ADDFILE) | cliente |
| Response | `0x02` | tipo `1`, status `1` (`0x01` SUCCESS, `0x02` ERROR) | servidor |
| Header | `0x03` | tipo `1`, tamanho do nome `1`, tamanho do arquivo `8`, nome `0..255` | cliente |
| Data | `0x04` | tipo `1`, sequência `4`, tamanho do payload `2`, payload `1..1024` | cliente |
| Checksum | `0x05` | tipo `1`, SHA-1 do arquivo `20` | cliente |
| ACK | `0x06` | tipo `1`, sequência `4` (`0` para Request/Header; a do Data) | servidor |

Fluxo de um upload (pare e espere): Request → ACK(0); Header → ACK(0); Data com sequência 1, 2, 3… → ACK(sequência) de cada um; Checksum → Response. O cliente só envia a próxima mensagem depois de receber a confirmação da anterior. Sem confirmação em **200 ms**, reenvia; depois de **mais de 5 reenvios** seguidos, desiste.

O servidor só grava o Data com a sequência esperada; um Data já gravado apenas recebe o ACK de novo (o ACK anterior se perdeu) e um Data à frente do esperado é ignorado. Request, Header e Checksum repetidos recebem a mesma resposta de antes. No Checksum, o servidor confere o tamanho e o SHA-1 antes de mover o arquivo temporário para `server-data/`. Upload parado por 15 s é descartado. Nomes com `/`, `\` ou `..` são recusados. O protocolo funciona para texto, binários e arquivo vazio.

## Testar tamanhos e formatos

Execute o cliente com um texto pequeno, uma imagem/PDF e um arquivo de aproximadamente 4 MiB. Compare hashes SHA-1 do original e da cópia em `server-data/` com `Get-FileHash -Algorithm SHA1`.

Após compilar o servidor, `node test/integration.js` cria arquivos temporários de 100 bytes, 4 KiB, 4 MiB e um vazio, envia os quatro em paralelo, reenvia um deles com outro conteúdo (deve substituir) e compara cada cópia byte a byte. O teste não altera `server-data/` desta pasta.
