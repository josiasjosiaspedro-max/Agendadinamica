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
