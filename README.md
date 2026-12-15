# Suporte League

Acompanhamento diário e ranking (gamificação) para o time de atendimento.

- **Admin:** modal com lançamento de resultados, metas e regras, bônus manuais e cadastro de atendentes.
- **Avatares:** 26 bonecos desenhados em SVG, masculinos e femininos: astronauta, ninja, robô, mago, cavaleiro, pirata, viking, alien, herói, piloto, rockstar, lutador, rei, DJ, gamer e elfo, mais princesa, rainha, fada, sereia, bruxa, guerreira, heroína, cientista, pop star e gamer girl. Eles aparecem sobre a cor que a pessoa escolhe. Quem ainda tinha avatar em emoji recebe um boneco equivalente ao abrir o banco. As imagens ficam em `public/js/bonecos.js`, sem arquivos externos.
- **Tema claro/escuro:** a primeira visita é sempre clara. A escolha feita pelo botão 🌙/☀️ fica gravada **na conta** e vale em qualquer aparelho depois do login; no navegador ela também fica guardada, para a tela de login e o ranking aberto sem login.
- **Cadastro em lote:** na aba *Atendentes*, o admin cola os nomes completos (um por linha, login opcional após `;`) e define uma **senha padrão**. Todos entram com ela, são obrigados a trocá-la no primeiro acesso e ficam sem apelido. A senha padrão é digitada na hora e nunca fica no código.
- **Apelido com moderação:** cada pessoa escolhe o próprio apelido (2 a 24 caracteres, único no time) na área individual. Ele só aparece para o time depois que o admin **aprova** (ou recusa) na aba *Atendentes*; o admin também pode editar ou tirar o apelido a qualquer momento. Enquanto não há apelido aprovado, o painel mostra "Novo jogador", nunca o nome completo. Cadastros antigos, sem apelido, continuam pelo nome.
- **Senhas:** o admin pode **gerar uma senha temporária** ou **voltar à senha padrão** de qualquer pessoa. Depois de um reset a pessoa é obrigada a criar uma senha própria, **diferente da atual e das últimas 5 que já usou** (guardamos só o hash).
- **Atendente:** área individual (pontos, indicadores, evolução, notas do CSAT, nível, posição).
- **Mural do time:** atendentes e administrador deixam recados curtos (140 caracteres, até 5 por dia por atendente); o administrador destaca (fixa no ranking) e apaga qualquer um.
- **Painel de ranking:** é a página inicial (`/`), aberta a quem tiver o link, só nome e pontos; o ranking (pódio, lista e esteira de ontem) fica no alto e os cartões (mural, missões, evoluções) logo abaixo. O botão **Minha área** (no alto) leva ao login (`/area`): o sistema reconhece administrador (Painel de controle) e atendente (área individual).

## Gamificação

- **Pontos do dia:** 100 na meta; cada degrau a favor soma, contra tira (0 a 120 por indicador), depois os pesos. Trava: CSAT abaixo do mínimo faz o TMA valer metade.
- **Indicadores e pesos padrão:** CSAT 30% · FCR 25% · Qualidade de registro 25% · TMA 20% (tudo ajustável em *Metas e regras*).
- **Qualidade de registro:** registros feitos no IXC ÷ volume atendido no OPA, em %. Padrão: meta 95%, cada ponto percentual vale ±2. No lançamento o admin informa os dois números (volume do OPA e registros do IXC); o volume deixou de pontuar sozinho.
- **Bancos antigos:** ao abrir, o sistema cria uma versão de metas a partir do dia com o novo modelo (mantendo as metas de CSAT, FCR e TMA). Dias anteriores mantêm as regras e os pontos que já tinham.
- **Sequência:** dias seguidos com 100+ pontos. Do 2º dia em diante o dia ganha +5 por dia de sequência (2º: +5, 3º: +10…), teto +25. Folgas/fins de semana não quebram (só um dia abaixo de 100). Recomeça a cada mês.
- **Bônus manual:** o admin concede pontos (0,1 a 100) com motivo; "Elogio de cliente" libera a conquista 💬. Só soma, nunca tira.
- **Missão do time:** em cada semana (segunda a domingo), se TODOS os atendentes que lançaram tiverem CSAT semanal (média de todas as notas da semana) igual ou acima da meta, cada um ganha +20 pontos. O bônus só vale com a semana encerrada e cai no mês do último dia lançado dela. O painel público mostra só o andamento ("4 de 6 no alvo"), nunca quem falta.
- **Pontos do mês** = pontos dos dias + sequência + bônus + missão. É o que define nível e ranking.
- **Níveis (no mês):** Bronze 0 · Prata 1500 · Ouro 2000 · Diamante 2400.
- **Conquistas:** 5 e 10 dias seguidos, Dia 110+, CSAT 5,0, FCR 95%+, Nível Ouro, Nível Diamante, Elogio de cliente. Calculadas na hora a partir do histórico (mudar uma regra vale retroativamente).
- As conquistas aparecem só na área do atendente; o painel público mostra apenas pontos.

## Rodar localmente

```
npm install
npm start            # http://localhost:3000, grava em data/db.json (só para testes)
npm test
```

Na primeira execução é criado o administrador (`ADMIN_USER`, padrão `admin`; senha em `ADMIN_PASSWORD` ou gerada e mostrada no console).

## Armazenamento

| Situação | Onde fica |
|---|---|
| `MONGODB_URI` definida | MongoDB (coleções `users`, `configs`, `entries`; índices criados sozinhos) |
| sem `MONGODB_URI` | arquivo `data/db.json` (desenvolvimento/demonstração) |

As senhas ficam só como hash (scrypt com sal). O código de armazenamento está isolado em `server/drivers/`.

## Colocar online com MongoDB Atlas

1. **Atlas** (cloud.mongodb.com): crie um cluster gratuito (M0) → *Database Access*: crie um usuário com senha → *Network Access*: libere o IP do servidor (ou `0.0.0.0/0` se a hospedagem não tiver IP fixo; a proteção passa a ser a senha do usuário do banco) → *Connect → Drivers*: copie a string `mongodb+srv://...`.
2. **Teste a conexão e o código** (opcional, recomendado), com um banco só para teste:
   ```powershell
   $env:MONGODB_URI_TESTE = "mongodb+srv://..."; $env:MONGODB_DB_TESTE = "ranking_teste"; npm test
   ```
   (o nome do banco precisa terminar em `_teste`: o teste apaga o que houver nele).
3. **Variáveis de ambiente** no serviço de hospedagem (modelo em `.env.example`): `MONGODB_URI`, `MONGODB_DB`, `ADMIN_USER`, `ADMIN_PASSWORD`, `COOKIE_SECURE=1`, `TRUST_PROXY=1` (ou `2` se houver CDN na frente), `NODE_ENV=production` e, se quiser, `RANKING_TOKEN`.
4. **Comando de start:** `npm start` (Node 20+). Qualquer hospedagem Node serve (Render, Railway, Fly.io, VPS…). Como os dados ficam no Atlas, o disco da hospedagem pode ser descartável.
5. **Primeiro acesso:** entre com `ADMIN_USER` / `ADMIN_PASSWORD`, cadastre os atendentes e ajuste as metas. Ao cadastrar um atendente o sistema gera uma senha temporária (mostrada uma única vez); a pessoa é obrigada a criar a própria senha no primeiro acesso. Para quem esqueceu a senha, use "Gerar nova senha temporária" na aba Atendentes.

### Levar dados que já estão no JSON para o MongoDB

```
copy .env.example .env     # preencha MONGODB_URI e MONGODB_DB
npm run migrar             # copia data/db.json (ou DATA_DIR) → MongoDB; pode repetir sem duplicar
```

## Cuidados em produção

- **Sessões ficam na memória do servidor:** reiniciar/redeployar desconecta as pessoas (é só entrar de novo). Rode **uma instância**.
- **Backup:** ative os backups do Atlas (no M0 gratuito não há backup automático: exporte com `mongodump` de tempos em tempos ou use um plano pago).
- **HTTPS:** use `COOKIE_SECURE=1` (o cookie de login só trafega por HTTPS).
- **Painel de ranking aberto:** sem `RANKING_TOKEN` qualquer pessoa com o link vê nomes e pontos.
