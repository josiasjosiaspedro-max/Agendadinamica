import { expect, test } from '@playwright/test'

async function addTask(page,title) {
  await page.getByRole('button',{name:'Adicionar tarefa',exact:true}).click()
  await page.getByRole('textbox',{name:'Título'}).fill(title)
  await page.getByRole('button',{name:'Salvar',exact:true}).click()
}
async function authenticate(page,mode,email) {
  await expect(page.getByRole('heading',{name:'Entrar no Fluyr+'})).toBeVisible()
  if(mode==='register') {
    await page.getByRole('button',{name:'Criar conta',exact:true}).click()
    await page.getByRole('textbox',{name:'Nome',exact:true}).fill('Pessoa de Teste')
  }
  await page.getByRole('textbox',{name:'E-mail',exact:true}).fill(email)
  await page.getByLabel('Senha',{exact:true}).fill('exemplo-seguro-123')
  await page.getByRole('button',{name:mode==='register' ? 'Criar conta' : 'Entrar',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Meu dia',exact:true})).toBeVisible({timeout:15000})
}
test('Meu dia se adapta a celular, iPad vertical/horizontal e computador',async({page})=>{
  await page.goto('/')
  await authenticate(page,'register','layout-'+Date.now()+'@example.test')
  for (const [width,height] of [[320,740],[390,844],[768,1024],[1024,768],[1440,1000]]) {
    await page.setViewportSize({width,height})
    await page.goto('/')
    await expect(page.getByRole('heading',{name:'Meu dia',exact:true})).toBeVisible()
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const navigation=width<=720 ? page.getByRole('navigation',{name:'Navegação móvel'}) : page.getByRole('navigation',{name:'Menu principal'})
    await expect(navigation).toBeVisible()
    await navigation.getByRole('button',{name:'Agenda',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Agenda',exact:true})).toBeVisible()
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
test('cria tarefas e compromissos, identifica conflitos, conclui, pesquisa e alterna tema',async({page})=>{
  await page.goto('/')
  await authenticate(page,'register','tarefas-'+Date.now()+'@example.test')
  await addTask(page,'Organizar documentos')
  await expect(page.getByRole('button',{name:'Concluir Organizar documentos'})).toBeVisible()
  await page.getByRole('button',{name:'Concluir Organizar documentos'}).click()
  await expect(page.getByRole('button',{name:'Reabrir Organizar documentos'})).toHaveAttribute('aria-pressed','true')
  for(const [title,start,end] of [['Reunião','14:00','15:00'],['Consulta','14:30','15:30']]) {
    if(title==='Reunião') await page.getByRole('button',{name:'Adicionar compromisso'}).click()
    else {await page.getByRole('button',{name:'Novo item',exact:true}).click();await page.getByRole('button',{name:'Compromisso',exact:true}).click()}
    await page.getByLabel('Título',{exact:true}).fill(title)
    await page.getByLabel('Início',{exact:true}).fill(start)
    await page.getByLabel('Término',{exact:true}).fill(end)
    await page.getByRole('button',{name:'Salvar',exact:true}).click()
    if (title==='Consulta') {
      await expect(page.getByRole('alert')).toContainText('Conflito de horário com Reunião')
      await page.getByRole('button',{name:'Salvar mesmo assim'}).click()
    }
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox',{name:'Pesquisa global'}).fill('consulta')
  await page.getByRole('dialog').getByRole('button',{name:/Consulta Compromisso/}).click()
  await expect(page.getByLabel('Título',{exact:true})).toHaveValue('Consulta')
  await page.getByRole('button',{name:'Fechar',exact:true}).click()
  await page.getByRole('button',{name:'Personalizar',exact:true}).click()
  await page.getByRole('combobox',{name:'Tema',exact:true}).selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
})
test('duas sessões sincronizam após edição offline e preservam login e dados ao reabrir',async({browser,page})=>{
  const email='teste-'+Date.now()+'@example.test'
  await page.goto('/')
  await authenticate(page,'register',email)
  await page.evaluate(()=>navigator.serviceWorker.ready)
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true)
  const context=await browser.newContext({viewport:{width:820,height:1180}})
  const second=await context.newPage()
  await second.goto('http://localhost:3144/')
  await authenticate(second,'login',email)
  await page.context().setOffline(true)
  await addTask(page,'Pendente em modo offline')
  await expect(page.getByRole('button',{name:'Concluir Pendente em modo offline'})).toBeVisible()
  await expect(page.getByRole('status').filter({hasText:'Alteração salva'})).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button',{name:'Concluir Pendente em modo offline'})).toBeVisible()
  await expect(second.getByRole('button',{name:'Concluir Pendente em modo offline'})).toHaveCount(0)
  await page.context().setOffline(false)
  await expect(second.getByRole('button',{name:'Concluir Pendente em modo offline'})).toBeVisible({timeout:17000})
  await second.getByRole('button',{name:'Concluir Pendente em modo offline'}).click()
  await expect(page.getByRole('button',{name:'Reabrir Pendente em modo offline'})).toBeVisible({timeout:17000})
  await second.reload()
  await expect(second.getByRole('button',{name:'Reabrir Pendente em modo offline'})).toBeVisible()
  await context.close()
})

test('assistente propõe data e horário em português e pede revisão',async({page})=>{
  await page.goto('/')
  await authenticate(page,'register','assistente-'+Date.now()+'@example.test')
  await page.getByRole('button',{name:'Assistente',exact:true}).click()
  await page.getByLabel('Seu comando').fill('Agende uma reunião amanhã às 15h.')
  await page.getByRole('button',{name:'Interpretar'}).click()
  await expect(page.getByRole('heading',{name:'Revisar antes de salvar'})).toBeVisible()
  await expect(page.getByText(/Compromisso · .*15:00/)).toBeVisible()
  await page.getByRole('button',{name:'Revisar e salvar'}).click()
  await expect(page.getByLabel('Início',{exact:true})).toHaveValue('15:00')
  await expect(page.getByLabel('Título',{exact:true})).toHaveValue('uma reunião')
})


test('conta obrigatória bloqueia agenda e atalhos sem login',async({page})=>{
  await page.goto('/?view=calendar')
  await expect(page.getByRole('heading',{name:'Entrar no Fluyr+'})).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('heading',{name:'Agenda',exact:true})).toHaveCount(0)
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Adicionar tarefa',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'Criar conta',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Criar sua conta'})).toBeVisible()
  await page.getByRole('button',{name:'Voltar para entrar'}).click()
  await expect(page.getByRole('heading',{name:'Entrar no Fluyr+'})).toBeVisible()
  await page.goto('/')
  await authenticate(page,'register','obrigatoria-'+Date.now()+'@example.test')
  await page.reload()
  await expect(page.getByRole('heading',{name:'Meu dia',exact:true})).toBeVisible()
  await page.goto('/?view=settings')
  await page.getByRole('button',{name:'Sair da conta',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Entrar no Fluyr+'})).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
})
