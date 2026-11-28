# GabiTube

App Android para as crianças assistirem **só** os canais do YouTube que os pais escolherem.

## Como funciona
- **Área dos pais**: segure o cadeado 🔒 (canto de cima) por 5 segundos e digite a senha de 4 números. Cole o link do canal (`youtube.com/@canal`, link de `/channel/`, link de um vídeo do canal) ou de uma playlist. Dá para colar vários de uma vez.
- **Tela das crianças**: avatares dos canais no topo (tocar filtra), cards grandes só com miniatura e título — 1 por linha em pé, 2 deitado.
- **Player sem sugestões**: os controles são do próprio app (play/pausa, barra de tempo, próximo). As crianças não conseguem tocar em nada do YouTube; ao pausar, a tela do app cobre as sugestões; ao terminar, aparecem só 3 vídeos do mesmo canal. O app não abre o YouTube nem outros sites.
- Cada canal mostra os **15 vídeos mais recentes** (limite do feed oficial do YouTube). A lista se atualiza sozinha a cada 30 minutos.
- Opção: mostrar/esconder Shorts.

## Gerar o APK (pelo GitHub, sem instalar nada)
1. Crie um repositório novo no GitHub e envie todos os arquivos desta pasta.
2. Abra a aba **Actions**: o "Gerar APK" roda sozinho (uns 3–5 minutos).
3. Ao terminar, o APK aparece em **Releases** → `GabiTube.apk`. Baixe pelo celular e instale (permita "instalar apps desconhecidos").

## Onde mudar o visual
- Cores e fonte: topo de `app/src/main/assets/www/style.css` (variáveis `--bg`, `--primary`…).
- Nome do app: `app/src/main/res/values/strings.xml`.
- Logo: `app/src/main/assets/www/logo.webp`. Ícone: `app/src/main/res/drawable-nodpi/ic_launcher_fg.webp` (fundo em `values/themes.xml`, `tk_icon_bg`).

## Esqueci a senha
Limpe os dados do app (Configurações do Android → Apps → GabiTube → Armazenamento → Limpar dados). Isso também apaga a lista de canais.
