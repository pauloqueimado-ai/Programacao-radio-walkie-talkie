# Programação Rádios USB

Webapp independente em português de Portugal, adaptada a telemóvel e computador. Sem APK, sem servidor de dados e sem dependências externas. Versão 0.1.0 experimental.

## Publicação GitHub Pages

1. Colocar os ficheiros desta pasta na raiz do repositório, no ramo `main`.
2. Em **Settings → Pages**, escolher **Deploy from a branch**, ramo `main`, pasta `/ (root)`, e guardar.
3. Abrir o endereço HTTPS apresentado pelo GitHub Pages. Se o repositório for privado, a disponibilidade de Pages depende do plano; não publicar listas privadas na raiz do repositório.

O editor e o diagnóstico são independentes de ligação à internet depois de os recursos da página terem carregado. Não existe função de instalação APK nem garantia de funcionamento offline após fechar a página.

## Funções

- Importação de CSV com cabeçalhos CHIRP e ZIP contendo vários CSV; cada ficheiro é uma zona local.
- Edição de campos, criação de listas, filtro, validação estrutural e exportação CSV.
- Dados locais no armazenamento do navegador. Exportar regularmente para preservar cópias.
- Diagnóstico WebUSB no Chrome Android, com cabo de programação e adaptador USB-C OTG; Web Serial no Chrome de computador.
- Leitura experimental apenas do perfil UV-5R legado, com protocolo de clonagem a 9600 baud e confirmação de firmware. Guardar a captura parcial em BIN (não é uma imagem CHIRP integral), descodificar canais e comparar com um CSV.
- Não existe rotina de escrita de memórias. O rádio recebe apenas os comandos de negociação/leitura quando solicitados. Não se garante compatibilidade física até realizar testes com equipamento real.

## Matriz de compatibilidade

| Perfil | Editor CSV | USB físico |
| --- | --- | --- |
| UV-5R legado | Sim | Leitura experimental, não testada em rádio real |
| UV-50, UV-82, UV-5RH, UV-17, UV-25, BF-F8HP, BF-888S e outros | Sim, estrutura comum | Driver específico pendente |
| FTDI / CP210x / CDC | — | Driver WebUSB experimental, não validado em cabo real |
| CH34x / PL2303 | — | Identificação USB; implementação pendente |

A compatibilidade CHIRP com um modelo não implica que este programa tenha o mesmo driver. Um rádio VHF/UHF não passa a suportar CB27, DMR ou outros modos por importar um CSV. A validação estrutural não equivale a uma autorização de emissão. Verificar licença, banda e equipamento aplicáveis.

## Testes

Executar `node --test tests.mjs` em Node 24 ou superior. Para abrir a interface localmente, servir com um servidor HTTP em localhost (por exemplo `python3 -m http.server 8080`). Para uso no telemóvel, utilizar HTTPS.

## Referências técnicas

- Web Serial / WebUSB em Android: https://developer.chrome.com/docs/capabilities/serial
- CHIRP: https://chirpmyradio.com/
- Referência de protocolo UV-5R: https://github.com/kk7ds/chirp/blob/master/chirp/drivers/uv5r.py

Implementação própria, sem incorporar o código Python do CHIRP. A ligação USB e o protocolo não foram validados em hardware.
