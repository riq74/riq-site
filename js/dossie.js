(() => {
  const core = window.DossieCore;
  if (!core) return;

  const reveal = root => root.querySelectorAll('[data-flow-ui], [data-gate-ui], [data-estimate-ui]').forEach(node => { node.hidden = false; });
  const press = (buttons, active) => buttons.forEach(button => button.setAttribute('aria-pressed', String(button === active)));

  /* ------------------------------------------------- caminho do cadastro -- */
  const flow = document.querySelector('[data-flow]');
  if (flow) {
    reveal(flow);
    flow.querySelector('[data-flow-sequence]').open = false;

    const scenarioButtons = [...flow.querySelectorAll('[data-scenario]')];
    const stepButtons = [...flow.querySelectorAll('[data-step]')];
    const svg = flow.querySelector('[data-flow-svg]');
    const status = flow.querySelector('[data-flow-status]');
    const fields = Object.fromEntries([...flow.querySelectorAll('dd[data-flow]')].map(node => [node.dataset.flow, node]));
    const order = stepButtons.map(button => button.dataset.step);

    const responses = {
      confirmed: { status: 201, recordId: 'rf-0193' },
      uncertain: { timedOut: true },
      refused: { status: 422 },
    };

    const scenarioText = {
      confirmed: {
        name: 'Registro confirmado',
        observed: 'O servidor respondeu 201 com o identificador do registro.',
        unknown: 'Nada sobre o registro. Só a captura ainda precisa subir.',
        next: 'Anexar a captura ao registro confirmado.',
      },
      uncertain: {
        name: 'Sem confirmação',
        observed: 'O envio saiu e o tempo de espera acabou sem resposta.',
        unknown: 'Se o registro foi criado. Perder a confirmação não basta para concluir que o destino não recebeu.',
        next: 'Bloquear novo cadastro desta página e conferir na plataforma antes de qualquer reenvio.',
      },
      refused: {
        name: 'Recusa explícita',
        observed: 'O servidor recusou com 422 e apontou o campo com problema.',
        unknown: 'Nada. A recusa é explícita e o registro não foi criado.',
        next: 'Corrigir o campo e enviar de novo.',
      },
    };

    const shared = {
      ler: {
        input: 'Página perfil-exemplo.invalid/loja-ficticia com o título “Loja Fictícia Oficial”.',
        rule: 'O nome do perfil vem do seletor configurado para o tipo de página. Sem ele, vem do endereço e, por último, dos metadados. Telas de login são descartadas.',
        output: 'Campos preenchidos e captura numa janela fixa de 1280 × 768, feita depois que a página para de mudar.',
        limit: 'Se a página muda durante a captura, a extensão pede uma nova em vez de seguir com a imagem.',
      },
      conferir: {
        input: 'Campos preparados, captura ampliável e um aviso de cadastro parecido numa lista conhecida.',
        rule: 'Nada sai sem o analista conferir captura e campos. Um cadastro parecido pede confirmação explícita.',
        output: 'O analista aprova ou corrige.',
        limit: 'A extensão aponta a semelhança. Quem decide se é o mesmo caso é o analista.',
      },
      pendencia: {
        input: 'Cadastro aprovado para perfil-exemplo.invalid/loja-ficticia.',
        rule: 'A operação é gravada no navegador como “enviando” antes da requisição sair. Se o navegador reinicia no meio, ela volta como resultado incerto.',
        output: 'Uma pendência ligada ao endereço da página.',
        limit: 'A pendência fica no navegador do analista. Outro computador não a enxerga.',
      },
      enviar: {
        input: 'Uma requisição de criação de registro.',
        rule: 'Uma única tentativa. O envio não se repete sozinho, porque repetir pode criar um registro duplicado.',
        output: {
          confirmed: 'Resposta 201 com o identificador rf-0193.',
          uncertain: 'Tempo esgotado, sem código de resposta.',
          refused: 'Resposta 422: o campo “categoria” está vazio.',
        },
        limit: 'O servidor pode ter gravado mesmo quando a resposta não chega.',
      },
    };

    const branch = {
      resposta: {
        confirmed: {
          input: '201 Created, id rf-0193.',
          rule: 'Resposta 2xx com identificador conta como registro confirmado.',
          output: 'Confirmado.',
          limit: 'Confirma o registro, não a captura, que segue numa etapa própria.',
        },
        uncertain: {
          input: 'Tempo esgotado, sem código de resposta.',
          rule: 'Tempo esgotado, falha de rede, erro 5xx, códigos 408, 425 ou 429, ou 2xx sem identificador contam como resultado incerto.',
          output: 'Incerto.',
          limit: 'Perder a confirmação não basta para concluir que o destino não recebeu.',
        },
        refused: {
          input: '422, campo “categoria” vazio.',
          rule: 'Uma resposta 4xx que não convida a repetir (todas menos 408, 425 e 429) conta como recusa definitiva.',
          output: 'Recusado.',
          limit: 'A recusa vale para este conteúdo. O mesmo envio sem correção falha de novo.',
        },
      },
      acao: {
        confirmed: {
          input: 'Registro rf-0193 e a captura em PNG.',
          rule: 'A captura sobe como atualização do registro. Se só ela falhar, o botão reenvia apenas a captura.',
          output: 'Pendência removida e cadastro concluído.',
          limit: 'Reenviar a captura não repete o cadastro.',
        },
        uncertain: {
          input: 'Pendência incerta para o endereço da página.',
          rule: 'Um novo cadastro da mesma página fica bloqueado até o analista conferir na plataforma e confirmar com “Já conferi”.',
          output: 'O analista confere no destino e decide.',
          limit: 'A liberação depende de uma confirmação humana e explícita.',
        },
        refused: {
          input: 'A mensagem do servidor sobre o campo vazio.',
          rule: 'A pendência é removida e o formulário volta para correção.',
          output: 'O analista corrige e envia de novo.',
          limit: 'Reenviar é seguro aqui porque o servidor declarou que não gravou.',
        },
      },
    };

    const outcomes = Object.keys(scenarioText);
    const isBranch = id => outcomes.some(outcome => id.startsWith(outcome));
    const nodeFor = (id, outcome) => id === 'resposta' ? outcome : id === 'acao' ? outcome + '-acao' : id;
    const edgeTarget = { ler: 'conferir', conferir: 'pendencia', pendencia: 'enviar' };

    let scenario = 'confirmed';
    let step = 'resposta';

    function render() {
      const outcome = core.classifySubmission(responses[scenario]);
      const index = order.indexOf(step);
      const onPath = new Set(order.slice(0, index + 1).map(id => nodeFor(id, outcome)));
      const current = nodeFor(step, outcome);

      svg.querySelectorAll('[data-node]').forEach(node => {
        const id = node.dataset.node;
        node.classList.toggle('is-on', onPath.has(id));
        node.classList.toggle('is-current', id === current);
        node.classList.toggle('is-off', isBranch(id) && !id.startsWith(outcome));
      });
      svg.querySelectorAll('[data-edge]').forEach(edge => {
        const id = edge.dataset.edge;
        edge.classList.toggle('is-on', onPath.has(edgeTarget[id] || id));
        edge.classList.toggle('is-off', isBranch(id) && !id.startsWith(outcome));
      });

      press(scenarioButtons, scenarioButtons.find(button => button.dataset.scenario === scenario));
      stepButtons.forEach((button, at) => {
        if (at === index) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
        button.classList.toggle('is-done', at < index);
      });

      const text = scenarioText[outcome];
      const detail = branch[step]?.[outcome] || shared[step];
      fields.observed.textContent = text.observed;
      fields.unknown.textContent = text.unknown;
      fields.next.textContent = text.next;
      fields.input.textContent = detail.input;
      fields.rule.textContent = detail.rule;
      fields.output.textContent = typeof detail.output === 'object' ? detail.output[outcome] : detail.output;
      fields.limit.textContent = detail.limit;

      const label = stepButtons[index].lastChild.textContent.trim();
      status.textContent = text.name + '. Etapa ' + (index + 1) + ' de ' + order.length + ': ' + label + '.';
    }

    scenarioButtons.forEach(button => button.addEventListener('click', () => {
      scenario = button.dataset.scenario;
      if (order.indexOf(step) < order.indexOf('resposta')) step = 'resposta';
      render();
    }));
    stepButtons.forEach(button => button.addEventListener('click', () => {
      step = button.dataset.step;
      render();
    }));
    flow.querySelector('.flow__steps').addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const at = stepButtons.indexOf(document.activeElement);
      if (at < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? stepButtons.length - 1 :
        (at + (event.key === 'ArrowDown' ? 1 : -1) + stepButtons.length) % stepButtons.length;
      stepButtons[next].focus();
      stepButtons[next].click();
    });
    svg.addEventListener('click', event => {
      const node = event.target.closest('[data-node]');
      if (!node) return;
      const id = node.dataset.node;
      const outcome = id.replace('-acao', '');
      if (scenarioText[outcome]) {
        scenario = outcome;
        step = id.endsWith('-acao') ? 'acao' : 'resposta';
      } else {
        step = id;
      }
      render();
    });

    render();
  }

  /* --------------------------------------------- conferência da notificação -- */
  const gate = document.querySelector('[data-gate]');
  if (gate) {
    reveal(gate);
    gate.querySelector('[data-gate-static]').hidden = true;

    const buttons = [...gate.querySelectorAll('[data-gate-scenario]')];
    const copyList = gate.querySelector('[data-gate-copy]');
    const checks = gate.querySelector('[data-gate-checks]');
    const verdict = gate.querySelector('[data-gate-verdict]');
    const expected = ['captura-pagina.png', 'autorizacao.pdf'];
    const baseCopy = {
      pageId: 'pg-4471',
      sent: false,
      to: 'abuso@hospedagem-exemplo.invalid',
      subject: 'Página abusiva em oferta-relampago.invalid',
      body: 'Identificamos uma página que imita uma loja e pede dados de pagamento. Seguem a captura e a autorização para o pedido de remoção.',
      attachments: [...expected],
    };

    const scenarios = {
      ready: { after: ['nt-210', 'nt-233'], copy: baseCopy },
      attachment: { after: ['nt-210', 'nt-233'], copy: { ...baseCopy, attachments: ['captura-pagina.png'] } },
      lost: { after: ['nt-210'], copy: null },
    };

    const marks = { pass: 'Passou', fail: 'Falhou', unknown: 'Sem resposta' };

    function row(term, value) {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = term;
      dd.textContent = value;
      wrap.append(dt, dd);
      return wrap;
    }

    function render(name) {
      const scenario = scenarios[name];
      const result = core.reviewSavedCopy({ before: ['nt-210'], after: scenario.after, copy: scenario.copy, pageId: 'pg-4471', expectedAttachments: expected });
      press(buttons, buttons.find(button => button.dataset.gateScenario === name));

      if (scenario.copy) {
        copyList.replaceChildren(
          row('Página', scenario.copy.pageId),
          row('Estado', scenario.copy.sent ? 'enviada' : 'não enviada'),
          row('Para', scenario.copy.to),
          row('Assunto', scenario.copy.subject),
          row('Texto', scenario.copy.body),
          row('Anexos', scenario.copy.attachments.join(', ')),
        );
      } else {
        copyList.replaceChildren(
          row('Pedido de geração', 'sem resposta'),
          row('Consultas', '3, com esperas de 1 s e 2 s'),
          row('Notificações novas', 'nenhuma encontrada'),
        );
      }

      checks.replaceChildren(...result.checks.map(check => {
        const item = document.createElement('li');
        item.className = 'checklist__item checklist__item--' + check.state;
        const mark = document.createElement('span');
        mark.className = 'state-mark state-mark--' + check.state;
        mark.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'checklist__label';
        label.textContent = check.label;
        const state = document.createElement('span');
        state.className = 'checklist__state';
        state.textContent = marks[check.state] + ' · ' + check.detail;
        item.append(mark, label, state);
        return item;
      }));

      verdict.className = 'gate__verdict gate__verdict--' + result.verdict;
      verdict.textContent = result.verdict === 'ready'
        ? 'Envio liberado. Depois do pedido, só conta como enviado quando a plataforma responde que enviou.'
        : result.verdict === 'blocked'
          ? 'Envio bloqueado: falta ' + result.missing.join(', ') + '. A revisão volta para o analista.'
          : 'Pendência mantida. O analista confere na plataforma antes de qualquer nova tentativa, e a lista de notificações é checada de novo antes de liberar.';
    }

    buttons.forEach(button => button.addEventListener('click', () => render(button.dataset.gateScenario)));
    render('ready');
  }

  /* ------------------------------------------------------------ estimativa -- */
  const estimate = document.querySelector('[data-estimate]');
  if (estimate) {
    reveal(estimate);
    estimate.querySelector('[data-estimate-static]').hidden = true;
    const buttons = [...estimate.querySelectorAll('[data-records]')];
    const value = estimate.querySelector('.estimate__value');
    const formula = estimate.querySelector('.estimate__formula');
    const minutes = core.decimal(core.savedSeconds() / 60, 2);

    function render(button) {
      const records = Number(button.dataset.records);
      const hours = core.estimatedHours(records);
      press(buttons, button);
      value.textContent = 'cerca de ' + core.integer(Math.round(hours)) + ' horas estimadas';
      formula.textContent = core.integer(records) + ' × ' + minutes + ' min ÷ 60 = ' + core.decimal(hours) + ' h estimadas';
    }

    buttons.forEach(button => button.addEventListener('click', () => render(button)));
    render(buttons.find(button => button.getAttribute('aria-pressed') === 'true'));
  }
})();
