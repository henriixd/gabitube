# GabiTube na Google Play: guia passo a passo

## Arquivos
| Arquivo | Para quê |
|---|---|
| `GabiTube-PlayStore.aab` | O arquivo que você envia para a Play Console (já assinado com a sua chave de upload) |
| `gabitube-upload.jks` + senha | Sua **chave de upload**. Guarde no Google Drive E em outro lugar. Sem ela você não consegue mandar atualizações (dá para pedir troca ao Google, mas demora) |
| `icone-512.png` | Ícone da loja (512×512) |
| `destaque-1024x500.png` | Imagem de destaque (1024×500) |
| `GabiTube-Casa.apk` | Versão para instalar em casa (player blindado). Não vai para a loja |

Política de privacidade (link para colar na Play Console):
**https://henriixd.github.io/gabitube/privacidade.html**

---

## 1. Criar a conta (uma vez)
1. Acesse **play.google.com/console/signup** com a conta Google que vai ser a "dona" do app.
2. Escolha **Conta pessoal**, pague a taxa única de **US$ 25** (cartão de crédito/débito, não pré-pago) e confirme sua identidade (documento).
3. Verifique o telefone e o e-mail pedidos.

## 2. Criar o app
Play Console → **Criar app**
- Nome do app: **GabiTube**
- Idioma padrão: **Português (Brasil)**
- App ou jogo: **App**
- Gratuito ou pago: **Gratuito** (mais fácil de ser aprovado; dá para mudar só de pago para gratuito, não o contrário)
- Marque as declarações e clique em Criar.

## 3. Textos da página da loja
**Nome:** GabiTube

**Descrição curta** (até 80 caracteres):
> Vídeos só dos canais que os pais escolhem. Sem sugestões, sem surpresas.

**Descrição completa:**
> O GabiTube é o jeito tranquilo de deixar as crianças assistirem vídeos: elas veem **somente os canais e playlists que você escolheu**.
>
> ⭐ VOCÊ ESCOLHE OS CANAIS
> Na área dos pais, cole o link do canal ou da playlist do YouTube. Os vídeos mais recentes aparecem na hora para as crianças.
>
> 🧒 FEITO PARA OS PEQUENOS
> Tela simples, com as fotos dos canais no topo e vídeos grandes. Tocar na foto do canal mostra só os vídeos dele.
>
> 🔒 ÁREA DOS PAIS PROTEGIDA
> Para mudar os canais é preciso segurar o cadeado por 5 segundos e digitar a sua senha. Links que levariam para fora do app também pedem a senha.
>
> 🙅 SEM SUGESTÕES ALEATÓRIAS
> Quando o vídeo acaba, aparecem apenas outros vídeos do mesmo canal.
>
> 🔐 PRIVACIDADE
> Sem cadastro, sem anúncios próprios e sem coleta de dados. A lista de canais e a senha ficam só no seu aparelho.
>
> Os vídeos são exibidos pelo player oficial do YouTube. O GabiTube não é afiliado ao YouTube nem ao Google. Alguns canais não permitem que seus vídeos sejam exibidos fora do YouTube; nesse caso o app avisa na área dos pais.

**Imagens:** ícone 512, destaque 1024×500 e **pelo menos 2 capturas de tela do celular** (tire no seu celular: a tela inicial com os canais, um vídeo tocando e a área dos pais).

**Categoria:** Entretenimento (ou Educação, se a maioria dos canais for educativa). **E-mail de contato:** o seu.

## 4. Questionários do "Conteúdo do app"
- **Política de privacidade:** cole o link acima.
- **Acesso ao app:** "Todas as funcionalidades estão disponíveis sem restrições especiais" e explique: *"A área dos pais abre segurando o cadeado no topo por 5 segundos; na primeira vez o próprio revisor cria a senha."*
- **Anúncios:** Não, o app não contém anúncios. (Os vídeos do YouTube podem ter anúncios do próprio YouTube; se perguntarem, mencione isso.)
- **Classificação de conteúdo:** preencha o questionário (categoria "Todos os outros tipos de app"); responda **Não** para violência, sexo, linguagem, drogas, apostas. Marque que o app permite assistir **conteúdo de terceiros (vídeos do YouTube)**.
- **Público-alvo:** marque as faixas de idade das crianças (ex.: até 5, 6–8, 9–12) e também **18+** (os pais usam a área de configuração). Isso coloca o app no **programa Famílias**, que é mais rigoroso, mas é o correto para um app infantil.
- **Segurança dos dados:**
  - Coleta dados? **Não**.
  - Compartilha dados? **Não**.
  - Os dados são criptografados em trânsito? **Sim** (tudo é HTTPS).
  - Os usuários podem pedir exclusão? Não se aplica (nada é coletado; desinstalar apaga tudo).
- **Apps de notícias / Saúde / Governo / Financeiro:** Não.

## 5. Teste fechado com 12 testadores (obrigatório em conta pessoal nova)
1. Play Console → **Testar e lançar → Teste fechado** → criar faixa (ex.: "Família").
2. **Testadores:** crie uma lista de e-mails (contas Google/Gmail) com **15 a 20 pessoas** (mínimo 12; sobrando é melhor, se alguém sair a contagem para).
3. **Criar versão** → enviar `GabiTube-PlayStore.aab` → na primeira vez aceite o **Play App Signing** (o Google guarda a chave final; você usa a chave de upload) → salvar → enviar para revisão.
4. Depois de aprovado, copie o **link de participação** e mande para os testadores. Cada um precisa:
   - abrir o link com o Gmail que você cadastrou e tocar em **"Torne-se um testador"**;
   - instalar o GabiTube pela Play Store e **não sair do teste por 14 dias**;
   - abrir o app de vez em quando (o Google olha se o app foi usado).
5. Depois de **14 dias seguidos com 12+ testadores**, aparece **"Solicitar acesso à produção"**. Responda as perguntas sobre o teste (o que os testadores acharam, o que você melhorou). Aprovado → publique em Produção.

## 6. Atualizações futuras
A cada mudança, o GitHub gera um `.aab` novo (sem assinatura). Ele precisa ser assinado com a sua `gabitube-upload.jks`, e o número de versão (`versionCode`) tem que subir. É só me pedir que eu faço.
