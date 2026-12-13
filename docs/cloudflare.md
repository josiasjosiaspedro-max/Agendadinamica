# Fluyr+ — Cloudflare (experimental, não publicado)

Este alvo usa Workers Static Assets e um Durable Object SQLite, não D1. O servidor Node permanece disponível. O objeto central preserva o isolamento por conta e as transações síncronas existentes, mas não oferece RLS PostgreSQL. A chave VAPID é persistida no armazenamento privado do objeto. O Cron Trigger chama a fila a cada minuto; o horário real depende da disponibilidade e das cotas da plataforma.

**Não implantar antes da validação do runtime local, da conta Workers Free e das credenciais.** O banco é novo e separado: não importa automaticamente a base Node antiga. Se houver dados reais, exportar e migrar com procedimento validado antes de trocar de ambiente.

## Verificação sem publicar

```sh
npm ci
npm run build
npm test
npx --yes wrangler@4.145.0 deploy --dry-run --outdir .wrangler-dry-run
node tests/cloudflare-smoke.mjs
```

No plano gratuito, conferir limites de requisições, duração e linhas SQL lidas/escritas. O painel interno não substitui os contadores do provedor. Não autorizar upgrades. O uso de um objeto único limita escala; não anunciar suporte ilimitado.

## Configuração após validar

- Configurar PUBLIC_ORIGIN com o endereço HTTPS oficial sem barra final.
- Configurar BREVO_API_KEY como segredo, MAIL_FROM e VAPID_SUBJECT com remetente/contato válidos. Nunca gravar a chave no Git.
- Opcional: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e ADMIN_EMAIL.
- Confirmar o plano Workers Free no painel Cloudflare; não ativar cobrança.
- Validar autenticação e sincronização, recuperação de senha, upload, exclusão, atualização da PWA e recebimento Web Push no iPhone e iPad. Testar cron e medir cotas.
- Usar o endereço workers.dev atribuído após uma implantação efetiva. Não tratar o nome do Worker como URL verificada.

A compatibilidade do web-push, das operações SQLite e do runtime Cloudflare precisa ser verificada antes da abertura ao público. A versão experimental não configura serviços externos.

O teste local usa a configuração wrangler.test.toml e um remetente fictício, sem chamar Brevo. Verifica o runtime Workers, SQLite persistente após reinício, login, isolamento, sincronização, anexos e a fila de lembretes. Não é um teste de entrega push no aparelho. Nunca publique o fixture de teste.

## Publicação assistida via GitHub Actions

O fluxo **Publicar Fluyr+ (Workers Free)** é manual, exclusivo da branch main e não é acionado por commits. Antes de executá-lo, confirme no painel da Cloudflare que o plano Workers Free está ativo e que o nome fluyr-plus não pertence a outro projeto. O fluxo não verifica independentemente a situação do faturamento da conta e não muda planos.

Crie o ambiente fluyr-production em Settings > Environments do repositório. Cadastre nele os segredos CLOUDFLARE_API_TOKEN (restrito à conta e às permissões necessárias de implantação), CLOUDFLARE_ACCOUNT_ID e BREVO_API_KEY. Cadastre as variáveis PUBLIC_ORIGIN (https://fluyr-plus.<subdomínio-da-conta>.workers.dev), MAIL_FROM e VAPID_SUBJECT. Não publique chaves em commits, issues, comentários ou mensagens. Confirme que o subdomínio e o remetente existem e que o Brevo permanece no plano gratuito. A origem deve ser o endereço real da conta, não um exemplo.

Em Actions, abra Publicar Fluyr+ (Workers Free), clique Run workflow, marque a confirmação do plano gratuito e execute. O fluxo exige todos os testes locais, compila a versão oficial e verifica a disponibilidade HTTPS após publicar. A verificação não substitui testes físicos de entrega de e-mail e push. Se falhar, consulte o log antes de repetir. Não habilite serviços pagos para corrigir falhas. Não publique o ambiente de teste.
