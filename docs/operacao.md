# Arquitetura e operação com orçamento de R$ 0,00

## Componentes em execução

React e Vite geram a interface. O servidor Node.js fornece API no mesmo endereço e guarda dados no SQLite em modo WAL. A PWA mantém o aplicativo em cache no Service Worker. Os dados e operações pendentes ficam em IndexedDB por conta ou no escopo local. O servidor usa versões para detectar conflitos e chaves de operação para tornar reenvios idempotentes. Sessões abertas sincronizam aproximadamente a cada 7 segundos enquanto visíveis e também ao recuperar conectividade. ETags evitam transferir uma resposta idêntica. O servidor ainda lê a lista de registros autorizados para calcular a versão da resposta. Anexos são recuperados sob demanda e exigem autorização.

O isolamento está nas consultas, nas verificações de proprietário e nas permissões de convite do servidor. A implantação atual usa SQLite e, por isso, não implementa Row Level Security do PostgreSQL. O banco e os anexos ficam no volume privado do servidor. Cookies de sessão são HttpOnly e SameSite. Com HTTPS, recebem também o atributo Secure. O servidor guarda apenas hashes de tokens de sessão e códigos de autenticação e usa scrypt com salt por conta. Chaves privadas, banco, variáveis locais e arquivos de testes ficam fora do repositório. A implantação pressupõe uma única instância Node com acesso exclusivo ao volume.

## Publicação

Para uma instância oficial, o servidor precisa de uma máquina continuamente disponível, HTTPS, armazenamento persistente e um remetente SMTP autenticado. Com recursos já disponíveis, a licença do software, a PWA, o agendamento local e o protocolo Web Push não adicionam fatura de serviço. Energia, conectividade, recursos preexistentes e o custo do plano do proprietário não foram medidos. A prévia privada do ambiente de desenvolvimento é temporária. Seu volume, seu endereço e seu tempo de execução dependem da sessão do ambiente.

Defina `PUBLIC_ORIGIN` como o endereço HTTPS público canônico sem barra final. Use um supervisor do sistema para manter o processo disponível e um proxy reverso HTTPS para a porta da aplicação. Configure `DATA_DIR` para um diretório persistente de acesso restrito. Configure `SMTP_URL` e `MAIL_FROM` com um remetente verificado. Os e-mails transacionais estão em português. Sem SMTP, a versão configurada para produção recusa cadastro por senha. O painel de administração pode ser habilitado para um endereço exato em `ADMIN_EMAIL` antes do cadastro. A conta administrativa é ativada após confirmar o e-mail.

O código evita dependência de serviços pagos. O aplicativo não tem integração com faturamento, cadastro de cartão ou upgrade. Limites internos de referência são 256 MiB de dados ativos, 4 MiB por anexo, 25 MiB de anexos por conta e 290 e-mails reservados por dia com SMTP configurado. Podem ser ajustados no ambiente, respeitando as cotas do provedor. O painel calcula consumo registrado e exibe alertas em 70%, 85% e 95%. Limites de armazenamento e e-mail limitam operações que acrescentam dados ou solicitam mensagens. O volume real também inclui WAL, páginas livres, backups e o sistema de arquivos. O painel não mede faturas externas nem mede eletricidade ou banda do host. Os contadores de API são gravados em lotes e podem perder o lote mais recente em uma interrupção súbita.

## Serviços gratuitos avaliados

| Serviço | Cotas observadas | Impacto |
| --- | --- | --- |
| Supabase Free | Até 2 projetos gratuitos por proprietário/administrador entre organizações, 500 MB por banco, 1 GB de armazenamento, 5 GB de egress, 50 mil usuários ativos mensais, 500 mil chamadas Edge Functions e 2 milhões de mensagens Realtime incluídas. | A conexão mostrou dois projetos ativos de outros aplicativos. Nenhum foi alterado e não houve confirmação de vaga gratuita para o Fluyr+. Uma migração para PostgreSQL gerenciado exige projeto dedicado e políticas RLS verificadas. |
| Cloudflare Pages Free | 500 builds/mês e até 20 mil arquivos por site no plano Free. | Pode servir o frontend estático. A API, persistência, confirmação por SMTP e fila necessitam de um backend compatível. |
| Cloudflare Workers Free e D1 | 100 mil solicitações por dia, 10 ms de CPU por solicitação ou execução cron, 5 acionadores cron por conta, 5 milhões de linhas lidas e 100 mil escritas por dia e 5 GB totais no D1. | Uma migração exige mover o acesso SQLite síncrono para APIs assíncronas de D1 ou PostgreSQL, paginar a sincronização e medir agendamento e Web Push dentro dos limites. A aplicação Node atual não é implantável diretamente nesse runtime. |
| Brevo Free | Até 300 e-mails/dia no plano gratuito, sujeito à elegibilidade e à verificação do remetente. | Pode fornecer SMTP para confirmação e recuperação. A prévia usa nenhum remetente externo. |
| GitHub | Versionamento local e possibilidade de repositório privado mediante permissão de criação e escrita. | A credencial conectada recebeu HTTP 403 para criação do repositório. O código está disponível em Git local e em arquivo. |

Cotas verificadas em dezembro de 2026. Nenhum projeto hospedado foi contratado, nenhum cartão foi cadastrado e nenhum plano pago foi ativado. Custo adicional contratado neste trabalho de **R$ 0,00 mensal e R$ 0,00 anual**. A publicação oficial depende de validar uma instância persistente já disponível ou adaptar o backend a serviços gratuitos dedicados. Mudanças de plano, alterações de cota, expiração de sessões e suspensão por inatividade afetam futuros ambientes. Mantenha o provedor em plano gratuito e monitore as cotas antes de abrir a aplicação ao público.

- [Supabase · planos e cotas](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Cloudflare · limites de Pages](https://developers.cloudflare.com/pages/platform/limits/)
- [Cloudflare · limites de Workers](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare · cotas do D1](https://developers.cloudflare.com/d1/platform/pricing/)
- [Brevo · planos](https://www.brevo.com/pricing/)

## Web Push

A fila mantém próximos avisos até 21 dias à frente, materializa lembretes por ocorrência, horário e antecedência, e é processada a cada 15 segundos enquanto o servidor está ativo. Compromissos próximos programam os intervalos ainda futuros. Edições e exclusões substituem avisos pendentes. Avisos já aceitos pelo serviço do navegador podem permanecer no dispositivo. Uma configuração de silêncio registra o aviso na central sem emitir push durante o intervalo. Atrasos de mais de uma hora expiram na fila. Falhas temporárias recebem novas tentativas e inscrições expiradas são desabilitadas. A quantidade de dispositivos acompanha as inscrições ativas.

O navegador pode apresentar ações na notificação, como concluir e adiar 15 minutos. A central aceita 5, 15, 30 ou 60 minutos. Web Push necessita de permissão de usuário, sessão válida, Service Worker registrado e um endereço HTTPS estável, com exceção de localhost em navegadores de desenvolvimento. Um aceite HTTP do provedor não confirma exibição no dispositivo. Exibições podem ser afetadas por modos de foco, suspensão, expiração da sessão, revogação de permissão e disponibilidade do provedor. Em uma interrupção que ocorra entre aceite externo e gravação do resultado, o servidor não pode garantir deduplicação absoluta no provedor e usa a mesma etiqueta de aviso no navegador.

## Integrar o Google Agenda

Configure um cliente OAuth web, habilite Calendar API no projeto Google e registre os redirecionamentos `/api/google/callback` e `/api/google-calendar/callback` no endereço canônico. O login pede perfil e e-mail. A integração de calendário pede acesso separado a eventos e lista de calendários, e protege os tokens no servidor. Se o Google exigir verificação do app, mantenha o uso no modo de teste com contas autorizadas até atender às condições do provedor. Não foi feita conexão OAuth nesta entrega.

A troca pelo Google Agenda é iniciada manualmente pelo usuário. A importação usa uma janela a partir dos últimos 120 dias e até 1.000 resultados por rodada. A exportação trabalha com até 100 compromissos recentes por rodada. Alterações simultâneas são sinalizadas e alterações em instâncias especiais de séries Google exigem revisão. Exclusões locais não apagam automaticamente o evento no Google. ICS oferece transferência com outros calendários, com limitações em séries complexas, fusos não reconhecidos e eventos de vários dias.

## Backup e restauração

Execute `node --env-file-if-exists=.env server/backup.mjs /caminho/backup-novo`. O script usa a API online do SQLite para copiar o banco com segurança enquanto o app está aberto e guarda as chaves VAPID necessárias às inscrições e às credenciais criptografadas do Google Agenda. Mantenha o diretório de backup restrito e separado do volume principal. Não o envie ao GitHub.

Para restaurar, pare o servidor, preserve uma cópia do volume atual e aponte `DATA_DIR` para um diretório com os arquivos do backup. Reinicie, confirme a versão das migrações e teste login e acesso a registros. Backups antigos podem conter dados posteriormente excluídos. Defina retenção e controle de acesso antes de uma publicação oficial.
