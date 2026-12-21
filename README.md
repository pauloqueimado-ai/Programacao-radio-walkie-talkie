# Programação Rádios USB

Webapp independente em português de Portugal, adaptada a telemóvel e computador. Sem APK, sem servidor de dados e sem dependências externas. Versão 0.3.0 experimental.

## Publicação GitHub Pages

1. Colocar os ficheiros desta pasta na raiz do repositório, no ramo `main`.
2. Em **Settings → Pages**, escolher **Deploy from a branch**, ramo `main`, pasta `/ (root)`, e guardar.
3. Abrir o endereço HTTPS apresentado pelo GitHub Pages. Se o repositório for privado, a disponibilidade de Pages depende do plano; não publicar listas privadas na raiz do repositório.

O editor e o diagnóstico são independentes de ligação à internet depois de os recursos da página terem carregado. Não existe função de instalação APK nem garantia de funcionamento offline após fechar a página.

## Funções

- Importação de CSV com cabeçalhos CHIRP e ZIP contendo vários CSV; cada ficheiro é uma zona local.
- Edição de campos, criação de listas, filtro, validação estrutural e exportação CSV.
- Dados locais no armazenamento do navegador. Exportar regularmente para preservar cópias.
- Interface exclusivamente USB em Android e computador. O navegador deteta os dispositivos USB previamente autorizados; no primeiro acesso o utilizador tem de escolher/autorizar o cabo. Não existe seleção de cabo série convencional. Internamente, em computador, o navegador pode utilizar o driver USB-série (Web Serial com filtros VID USB) para conversores FTDI, CP210x, CH34x ou PL2303; o modo USB direto (WebUSB) é utilizado em Android e está disponível como alternativa no computador.
- A identificação automática apresenta o chipset e, quando disponíveis, os nomes anunciados pelo USB. Estes nomes identificam o dispositivo conectado, muitas vezes apenas o cabo, pelo que são apresentados como informação não confirmada. O modelo exato nunca é determinado apenas por VID/PID.
- Quando o utilizador confirma que se trata de um UV-5R legado, a aplicação tenta automaticamente identificar o firmware e ler as memórias sem escrita. A resposta compatível identifica uma família, não necessariamente o modelo/variante exato. Se a deteção falhar ou for outro modelo, a aplicação mantém o estado não confirmado e permite selecionar o perfil para gestão CSV. Não são tentados protocolos desconhecidos. A captura BIN não é descarregada automaticamente.
- Leitura experimental apenas do perfil UV-5R legado, com protocolo de clonagem a 9600 baud e confirmação de firmware. Guardar a captura parcial em BIN (não é uma imagem CHIRP integral), descodificar canais e comparar com um CSV.
- Não existe rotina de escrita de memórias. O rádio recebe apenas os comandos de negociação/leitura quando solicitados. Não se garante compatibilidade física até realizar testes com equipamento real.

## Matriz de compatibilidade

| Perfil | Editor CSV | USB físico |
| --- | --- | --- |
| UV-5R legado | Sim | Leitura experimental, não testada em rádio real |
| BF-A5 | Sim: posições 1–16, 400–470 MHz, FM/NFM; extração RX sem alterar origem | Identificação USB do cabo; protocolo do rádio pendente |
| UV-50, UV-82, UV-5RH, UV-17, UV-25, BF-F8HP, BF-888S e outros | Sim, estrutura comum | Driver específico pendente |
| FTDI / CP210x / CDC | — | Driver WebUSB experimental, não validado em cabo real |
| CH34x / PL2303 | — | Identificação USB; USB direto pendente, driver do sistema no computador experimental |

A compatibilidade CHIRP com um modelo não implica que este programa tenha o mesmo driver. Um rádio VHF/UHF não passa a suportar CB27, DMR ou outros modos por importar um CSV. A validação estrutural não equivale a uma autorização de emissão. Verificar licença, banda e equipamento aplicáveis.

## Testes

Executar `node --test tests.mjs` em Node 24 ou superior. Para abrir a interface localmente, servir com um servidor HTTP em localhost (por exemplo `python3 -m http.server 8080`). Para uso no telemóvel, utilizar HTTPS.

## Referências técnicas

- Web Serial / WebUSB em Android: https://developer.chrome.com/docs/capabilities/serial
- CHIRP: https://chirpmyradio.com/
- Referência de protocolo UV-5R: https://github.com/kk7ds/chirp/blob/master/chirp/drivers/uv5r.py

Implementação própria, sem incorporar o código Python do CHIRP. A ligação USB e o protocolo não foram validados em hardware.

## BF-A5 (v0.2.2)

Perfil selecionável e guardado localmente; especificações de referência: https://www.baofengradio.co/product/BF-A5.html (16 canais, 400–470 MHz, FM analógica). A numeração 1–16 destina-se ao editor; o formato binário e a correspondência real das memórias não foram confirmados. O modelo não é considerado identificado por um descritor USB. A lista CSV compatível estruturalmente não garante importação pelo software do fabricante nem pelo CHIRP. O botão de extração copia até 16 canais FM/NFM na ordem de origem, renumera e desativa TX; o utilizador confirma exclusões e a origem permanece intacta. A exportação BF-A5 bloqueia listas fora do perfil. Nenhum comando de clonagem BF-A5 é enviado.

## Diagnóstico USB (v0.2.3)

Android prefere WebUSB, mesmo quando Web Serial está disponível. O botão de diagnóstico abre um seletor sem filtros de VID/PID e mostra os descritores do dispositivo selecionado, sem abrir a ligação, configurar interfaces, escrever nem enviar comandos. Selecionar apenas o cabo de programação. Uma lista vazia não permite concluir a causa: verificar modo OTG, cabo de dados, permissões e compatibilidade WebUSB. O driver BF-A5 continua pendente.

## Correção WebUSB (v0.2.4)

O seletor de diagnóstico usa explicitamente `requestDevice({filters:[]})`, conforme o parâmetro WebUSB exigido pelo navegador Android. Mantém leitura exclusiva de descritores. Não foram efetuados testes físicos com o BF-A5.

## Fluxo simplificado (v0.3.0)

1. Selecionar cabo USB (WebUSB no Android, Web Serial com filtros USB no computador). No Android, o seletor sem filtros disponibiliza os dispositivos que o navegador permite; apenas ler descritores. Não se abre o transporte durante a seleção.
2. Escolher modelo manualmente. Nenhum protocolo é tentado por aproximação.
3. Leitura experimental apenas UV-5R legado, após confirmação; abrem-se interfaces apenas nesse momento. Guardar a captura parcial BIN antes de alterações. Escrita explícita desativada em todos os modelos.
4. CSV/ZIP continuam disponíveis sem rádio. É possível utilizar os CSV numa aplicação compatível externa (não existe integração direta com PocketCHIRP/CHIRP Engine).
Referências: https://chirpmyradio.com/projects/chirp/wiki/Beginners_Guide e https://pocketchirp.com/support.html .

## BF-A5: teste de leitura pelo protocolo BF-888 (v0.3.1)

A pedido do utilizador, o perfil BF-A5 oferece uma tentativa de leitura explícita baseada no protocolo BF-888/H777, uma hipótese de compatibilidade. Referência técnica: https://github.com/kk7ds/chirp/blob/master/chirp/drivers/h777.py . Implementação independente do protocolo, sem incorporar código Python. A negociação exige assinatura P3107 e ACKs válidos; apenas são enviados pedidos de leitura de 8 bytes, ACKs e saída do modo de programação. São capturados 992 bytes de memória do protocolo, além de 8 bytes de identificação no BIN. O mapa de 16 canais é interpretado experimentalmente; se a interpretação falhar, o BIN completo continua disponível. Não é uma confirmação do modelo comercial, nem uma garantia de compatibilidade ou restauro. Nenhuma escrita de memória é implementada. O suporte USB do cabo não mudou nesta versão. Sem ensaio físico.
