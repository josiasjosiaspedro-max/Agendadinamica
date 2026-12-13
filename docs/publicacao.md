# Publicação segura do Fluyr+

A aplicação atual necessita de Node.js 24, SQLite persistente e processo continuamente ativo. O contêiner incluído mantém o banco e as chaves no volume fluyr_data, fora do código. Não apague esse volume; não execute docker compose down -v.

## Orçamento autorizado: R$ 0

Use somente uma máquina já disponível, sem contratar plano, domínio ou disco. Não use o disco efêmero do Render para dados definitivos. O contêiner não é uma migração para Cloudflare Workers/D1: essa alternativa necessita reimplementação e testes do backend e das notificações.

## Configuração

1. Copie .env.example para .env, fora do Git.
2. Configure PUBLIC_ORIGIN com o endereço HTTPS definitivo sem barra final, SMTP_URL ou BREVO_API_KEY (API HTTPS), e MAIL_FROM com remetente verificado, VAPID_SUBJECT com contato válido e, opcionalmente, ADMIN_EMAIL. Não publique credenciais.
3. Execute docker compose up -d --build. Configure um proxy HTTPS existente para 127.0.0.1:3000; não exponha a porta diretamente.
4. Verifique /healthz, /manifest.webmanifest, /sw.js e a interface pelo endereço HTTPS. /healthz verifica o acesso ao banco, não a entrega de e-mail ou push.
5. Crie uma conta de teste, confirme o e-mail e entre com a mesma conta em dois aparelhos. Crie, edite, exclua e sincronize um compromisso, inclusive offline.
6. Instale a PWA no Safari do iPhone e iPad via Compartilhar > Adicionar à Tela de Início. Ative notificações em cada dispositivo e verifique a entrega com o app fechado. Teste reagendamento, cancelamento e os três intervalos padrão (24 h, 3 h, 1 h).
7. Execute e verifique um backup antes de abrir o sistema para uso real. Preserve o banco e as chaves VAPID; proteja os arquivos de backup.

## Estado

A preparação de contêiner, verificação de saúde e proteção de configuração não significa publicação realizada. A URL oficial, máquina persistente, HTTPS, credenciais SMTP e testes físicos continuam pendentes até serem efetivamente configurados e verificados. Não use dados reais em um ambiente temporário. Não há garantia de entrega exata de notificações quando o dispositivo ou servidor estiver offline.

A API HTTPS do Brevo é uma alternativa ao SMTP. Use uma chave privada e um remetente verificado, com plano gratuito e limite diário já configurado no servidor. O teste automatizado usa respostas simuladas; o envio real ainda exige configuração e validação.
