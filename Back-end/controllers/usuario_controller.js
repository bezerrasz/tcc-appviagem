'use strict';

const bcrypt = require('bcryptjs');
const db = require('../models');
const AppError = require('../utils/app_error');
const security = require('../config/security');
const fotoPerfil = require('../utils/foto_perfil');
const { usuarioPayload } = require('../utils/usuario_payload');

const TIPOS_VALIDOS = db.Usuario.rawAttributes.tipo.values;
const PSTATUS = security.CARONA_PASSAGEIRO_STATUS;

// Campos de texto do body podem chegar como numero, objeto etc.; so strings
// sao aceitas (o resto vira '' e cai na validacao normal, em vez de um 500).
function texto(valor) {
  return typeof valor === 'string' ? valor : '';
}

function validar(input) {
  const erros = {};
  const nome = texto(input.nome).trim();
  const email = texto(input.email).trim();
  const senha = texto(input.senha);

  if (nome.length < security.NOME_TAMANHO_MIN) {
    erros.nome = `Nome deve ter ao menos ${security.NOME_TAMANHO_MIN} caracteres.`;
  } else if (nome.length > security.NOME_TAMANHO_MAX) {
    erros.nome = `Nome deve ter no maximo ${security.NOME_TAMANHO_MAX} caracteres.`;
  }

  if (!security.EMAIL_REGEX.test(email) || email.length > security.EMAIL_TAMANHO_MAX) {
    erros.email = 'E-mail invalido.';
  }

  if (senha.length < security.SENHA_TAMANHO_MIN) {
    erros.senha = `Senha deve ter ao menos ${security.SENHA_TAMANHO_MIN} caracteres.`;
  } else if (Buffer.byteLength(senha, 'utf8') > security.SENHA_TAMANHO_MAX) {
    erros.senha = `Senha deve ter no maximo ${security.SENHA_TAMANHO_MAX} caracteres.`;
  }

  const cpfDigitos = (typeof input.cpf === 'string' || typeof input.cpf === 'number'
    ? String(input.cpf)
    : '').replace(/\D/g, '');
  if (cpfDigitos.length !== security.CPF_TAMANHO) {
    erros.cpf = `CPF deve ter ${security.CPF_TAMANHO} digitos.`;
  }

  const dataNasc = parseDataNascimento(input.dataNascimento);
  if (!dataNasc) {
    erros.dataNascimento = 'Data de nascimento invalida.';
  } else if (idadeEm(dataNasc) < security.IDADE_MINIMA) {
    erros.dataNascimento = `Usuario deve ter no minimo ${security.IDADE_MINIMA} anos.`;
  }

  if (!TIPOS_VALIDOS.includes(input.tipo)) {
    erros.tipo = `Tipo deve ser um de: ${TIPOS_VALIDOS.join(', ')}.`;
  }

  if (Object.keys(erros).length > 0) {
    throw AppError.validation('Dados invalidos.', erros);
  }

  return { cpfDigitos };
}

async function registrar(req, res) {
  try {
    const input = req.body;
    const { cpfDigitos } = validar(input);
    const email = input.email.trim().toLowerCase();
    const nome = input.nome.trim();

    const [emailExistente, cpfExistente, nomeExistente] = await Promise.all([
      db.Usuario.findOne({ where: { email } }),
      db.Usuario.findOne({ where: { cpf: cpfDigitos } }),
      db.Usuario.findOne({
        where: db.sequelize.where(
          db.sequelize.fn('LOWER', db.sequelize.col('nome')),
          nome.toLowerCase(),
        ),
      }),
    ]);
    if (emailExistente) {
      throw AppError.conflict('E-mail ja cadastrado.', { campo: 'email' });
    }
    if (cpfExistente) {
      throw AppError.conflict('CPF ja cadastrado.', { campo: 'cpf' });
    }
    if (nomeExistente) {
      throw AppError.conflict('Nome ja cadastrado.', { campo: 'nome' });
    }

    const senhaHash = await bcrypt.hash(input.senha, security.BCRYPT_COST);

    const usuario = await db.Usuario.create({
      nome: input.nome.trim(),
      email,
      senhaHash,
      dataNascimento: input.dataNascimento,
      cpf: cpfDigitos,
      tipo: input.tipo,
    });

    return res.status(201).json(usuarioPayload(usuario));
  } catch (err) {
    if (err instanceof AppError) {
      const status = err.type === 'CONFLICT' ? 409 : 400;
      return res.status(status).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    if (err.name === 'SequelizeUniqueConstraintError') {
      const campo = err.errors?.[0]?.path || 'campo';
      return res.status(409).json({
        error: 'CONFLICT',
        message: `${campo} ja cadastrado.`,
        details: { campo },
      });
    }
    console.error('[usuario_controller.registrar]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao registrar usuario.',
    });
  }
}

// Converte a data de nascimento (string 'AAAA-MM-DD', com ou sem horario) em
// Date. Null se ausente/invalida.
function parseDataNascimento(valor) {
  if (typeof valor !== 'string' || !valor) return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data;
}

// Calcula a idade em anos a partir de uma data de nascimento. 'AAAA-MM-DD' e
// interpretado como meia-noite UTC; usar os getters locais (UTC-3 no Brasil)
// voltava um dia e o usuario so "fazia aniversario" no dia seguinte.
function idadeEm(dataNasc) {
  const hoje = new Date();
  const ano = dataNasc.getUTCFullYear();
  const mes = dataNasc.getUTCMonth();
  const dia = dataNasc.getUTCDate();
  const aindaNaoFezAniversario = hoje.getMonth() < mes
    || (hoje.getMonth() === mes && hoje.getDate() < dia);
  return hoje.getFullYear() - ano - (aindaNaoFezAniversario ? 1 : 0);
}

// Atualiza o proprio perfil: e-mail, data de nascimento e chave Pix. Aceita
// atualizacao parcial (um campo por vez). Os saldos nao sao editaveis: so
// mudam quando um comprovante Pix e importado.
async function atualizarMe(req, res) {
  try {
    const idUsuario = req.user.idUsuario;
    const usuario = await db.Usuario.findByPk(idUsuario);
    if (!usuario) {
      throw AppError.notFound('Usuario nao encontrado.');
    }

    const erros = {};
    const mudancas = {};

    if (req.body.email !== undefined) {
      const email = texto(req.body.email).trim().toLowerCase();
      if (!security.EMAIL_REGEX.test(email) || email.length > security.EMAIL_TAMANHO_MAX) {
        erros.email = 'E-mail invalido.';
      } else if (email !== usuario.email) {
        const existente = await db.Usuario.findOne({ where: { email } });
        if (existente) {
          throw AppError.conflict('E-mail ja cadastrado.', { campo: 'email' });
        }
        mudancas.email = email;
      }
    }

    if (req.body.dataNascimento !== undefined) {
      const data = parseDataNascimento(req.body.dataNascimento);
      if (!data) {
        erros.dataNascimento = 'Data de nascimento invalida.';
      } else if (idadeEm(data) < security.IDADE_MINIMA) {
        erros.dataNascimento = `Usuario deve ter no minimo ${security.IDADE_MINIMA} anos.`;
      } else {
        mudancas.dataNascimento = req.body.dataNascimento;
      }
    }

    // Chave Pix: texto livre (CPF, celular, e-mail ou aleatoria). Vazio remove.
    if (req.body.chavePix !== undefined) {
      const chave = texto(req.body.chavePix).trim();
      if (chave.length > security.CHAVE_PIX_MAX) {
        erros.chavePix = `Chave Pix deve ter no maximo ${security.CHAVE_PIX_MAX} caracteres.`;
      } else {
        mudancas.chavePix = chave || null;
      }
    }

    if (Object.keys(erros).length > 0) {
      throw AppError.validation('Dados invalidos.', erros);
    }

    if (Object.keys(mudancas).length > 0) {
      await usuario.update(mudancas);
    }

    return res.status(200).json(usuarioPayload(usuario));
  } catch (err) {
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    // Dois usuarios trocando para o mesmo e-mail ao mesmo tempo: o findOne
    // acima passa nos dois e o indice unico barra o segundo.
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        error: 'CONFLICT',
        message: 'E-mail ja cadastrado.',
        details: { campo: 'email' },
      });
    }
    console.error('[usuario_controller.atualizarMe]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao atualizar perfil.',
    });
  }
}

// Busca usuarios por nome ou email (para adicionar a um grupo).
// Exige um termo minimo pra nao despejar a base inteira.
async function buscar(req, res) {
  try {
    const termo = texto(req.query.busca).trim();
    if (termo.length < security.BUSCA_TAMANHO_MIN) {
      return res.status(200).json([]);
    }

    const { Op } = db.Sequelize;
    // Escapa os curingas do LIKE: sem isso, buscar "%%" ou "__" listava
    // qualquer usuario (inclusive driblando o tamanho minimo do termo).
    const like = `%${termo.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    
    const usuarios = await db.Usuario.findAll({
      where: {
        ativo: true,
        [Op.or]: [
          { nome: { [Op.like]: like } },
          { email: { [Op.like]: like } },
        ],
      },
      attributes: ['idUsuario', 'nome', 'email', 'tipo'],
      order: [['nome', 'ASC']],
      limit: 20,
    });

    // Função de máscara de privacidade (LGPD)
    const mascararEmail = (email) => {
      if (!email || !email.includes('@')) return email;
      const [usuario, dominio] = email.split('@');
      // Mostra as 3 primeiras letras (ou só a 1ª se for um nome muito curto)
      const parteVisivel = usuario.length > 3 ? usuario.substring(0, 3) : usuario.charAt(0);
      return `${parteVisivel}***@${dominio}`;
    };

    return res.status(200).json(
      usuarios.map((u) => ({
        idUsuario: u.idUsuario,
        nome: u.nome,
        email: mascararEmail(u.email), // Agora o dado trafega protegido pela rede
        tipo: u.tipo,
      })),
    );
  } catch (err) {
    console.error('[usuario_controller.buscar]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao buscar usuarios.',
    });
  }
}

// Troca a foto de perfil do proprio usuario. O arquivo ja foi gravado pelo
// middleware receberFoto em uploads/profilePictures/<id>-<ms>.<ext>; aqui ele
// e validado, o nome vai para usuario.fotoPerfil e a foto anterior e apagada.
async function atualizarFoto(req, res) {
  const arquivo = req.file;
  try {
    if (!arquivo) {
      throw AppError.validation('Envie a imagem no campo "foto".');
    }
    if (!(await fotoPerfil.assinaturaValida(arquivo.path, arquivo.mimetype))) {
      throw AppError.validation('O arquivo enviado nao e uma imagem valida.');
    }

    const usuario = await db.Usuario.findByPk(req.user.idUsuario);
    if (!usuario) {
      throw AppError.notFound('Usuario nao encontrado.');
    }

    const anterior = usuario.fotoPerfil;
    await usuario.update({ fotoPerfil: arquivo.filename });
    // So apaga a antiga depois de gravar a nova no banco: se o update falhar,
    // o usuario continua com a foto que tinha. Dois envios no mesmo
    // milissegundo geram o mesmo nome; nesse caso a "antiga" e a atual.
    if (anterior !== arquivo.filename) {
      await fotoPerfil.remover(anterior);
    }

    return res.status(200).json(usuarioPayload(usuario));
  } catch (err) {
    // Arquivo recebido mas nao aproveitado (invalido ou erro no banco).
    if (arquivo) await fotoPerfil.remover(arquivo.filename);
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[usuario_controller.atualizarFoto]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao atualizar a foto de perfil.',
    });
  }
}

// Resumo financeiro do proprio usuario (tela Inicio):
//   - saldoPago / saldoRecebido: totais ja pagos/recebidos via Pix;
//   - aReceber: cada pagamento pendente das caronas que ele conduziu e ja
//     concluiu (por passageiro e carona), com o total pendente;
//   - totalGeral: saldoRecebido + total pendente.
async function financeiro(req, res) {
  try {
    const usuario = await db.Usuario.findByPk(req.user.idUsuario, {
      attributes: ['idUsuario', 'saldoPago', 'saldoRecebido'],
    });
    if (!usuario) {
      throw AppError.notFound('Usuario nao encontrado.');
    }

    const { Op } = db.Sequelize;
    const pendentes = await db.CaronaUsuario.findAll({
      where: {
        status: PSTATUS.APROVADO,
        dataPagamento: null,
        valorDevido: { [Op.gt]: 0 },
      },
      include: [
        {
          model: db.Carona,
          as: 'carona',
          required: true,
          where: {
            idMotorista: usuario.idUsuario,
            status: security.CARONA_STATUS.CONCLUIDA,
            ativo: true,
          },
          attributes: ['idCarona', 'data', 'destino'],
          include: [{ model: db.Grupo, as: 'grupo', attributes: ['nome'] }],
        },
        { model: db.Usuario, as: 'passageiro', attributes: ['idUsuario', 'nome'] },
      ],
      order: [[{ model: db.Carona, as: 'carona' }, 'data', 'DESC'], ['idPivot', 'ASC']],
    });

    // O lado do passageiro: o que ele ainda deve nas caronas concluidas em que
    // foi aprovado (antes so aparecia abrindo carona por carona).
    // aguardandoConfirmacao = comprovante ja enviado, falta o motorista confirmar.
    const devidos = await db.CaronaUsuario.findAll({
      where: {
        idPassageiro: usuario.idUsuario,
        status: PSTATUS.APROVADO,
        dataPagamento: null,
        valorDevido: { [Op.gt]: 0 },
      },
      include: [
        {
          model: db.Carona,
          as: 'carona',
          required: true,
          where: { status: security.CARONA_STATUS.CONCLUIDA, ativo: true },
          attributes: ['idCarona', 'data', 'destino'],
          include: [
            { model: db.Grupo, as: 'grupo', attributes: ['nome'] },
            { model: db.Usuario, as: 'motorista', attributes: ['idUsuario', 'nome'] },
          ],
        },
      ],
      order: [[{ model: db.Carona, as: 'carona' }, 'data', 'DESC'], ['idPivot', 'ASC']],
    });

    const aPagar = devidos.map((p) => ({
      idCarona: p.carona.idCarona,
      data: p.carona.data,
      destino: p.carona.destino,
      grupoNome: p.carona.grupo ? p.carona.grupo.nome : null,
      motoristaNome: p.carona.motorista ? p.carona.motorista.nome : null,
      valor: Number(p.valorDevido),
      aguardandoConfirmacao: Boolean(p.comprovante),
    }));

    const aReceber = pendentes.map((p) => ({
      idCarona: p.carona.idCarona,
      data: p.carona.data,
      destino: p.carona.destino,
      grupoNome: p.carona.grupo ? p.carona.grupo.nome : null,
      idPassageiro: p.idPassageiro,
      passageiroNome: p.passageiro ? p.passageiro.nome : null,
      valor: Number(p.valorDevido),
    }));

    // Soma em centavos para nao acumular erro de ponto flutuante.
    const centavos = (v) => Math.round(v * 100);
    const totalAReceber = aReceber.reduce((s, i) => s + centavos(i.valor), 0) / 100;
    const totalAPagar = aPagar.reduce((s, i) => s + centavos(i.valor), 0) / 100;
    const saldoRecebido = Number(usuario.saldoRecebido) || 0;

    return res.status(200).json({
      saldoPago: Number(usuario.saldoPago) || 0,
      saldoRecebido,
      aReceber,
      totalAReceber,
      aPagar,
      totalAPagar,
      totalGeral: (centavos(saldoRecebido) + centavos(totalAReceber)) / 100,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[usuario_controller.financeiro]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao carregar o resumo financeiro.',
    });
  }
}

// Limite de movimentos devolvidos por consulta (o total e sempre do periodo
// inteiro; so a lista e cortada).
const EXTRATO_LIMITE_MOVIMENTOS = 500;

// Converte um parametro de data do extrato: data/hora ISO 8601 (com fuso,
// ex.: 2026-11-01T03:00:00.000Z). Null se ausente ou invalida.
function parseInstante(valor) {
  if (typeof valor !== 'string' || !valor) return null;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? null : data;
}

// Extrato do proprio usuario num periodo [de, ate): quanto gastou e quanto
// ganhou, com a lista de movimentos. O app calcula semana/mes/ano (ou o
// intervalo escolhido) no fuso do usuario e manda os instantes ja prontos.
//
// Cada valor entra na data em que o dinheiro "andou":
//   - gasto como passageiro: Pix confirmado pelo motorista (dataPagamento);
//   - gasto como motorista: a propria parte do rateio, na conclusao da
//     carona (dataConclusao) - ele nao faz Pix, ja pagou abastecendo;
//   - ganho como motorista: Pix de passageiro confirmado (dataPagamento).
// Pendencias (ainda nao pagas) nao entram: continuam em "a pagar"/"a receber".
// Somando todos os periodos, os totais batem com saldoPago e saldoRecebido.
async function extrato(req, res) {
  try {
    const de = parseInstante(req.query.de);
    const ate = parseInstante(req.query.ate);
    const erros = {};
    if (!de) erros.de = 'Data inicial invalida.';
    if (!ate) erros.ate = 'Data final invalida.';
    if (de && ate && de >= ate) erros.ate = 'A data final deve ser depois da inicial.';
    if (Object.keys(erros).length > 0) {
      throw AppError.validation('Periodo invalido.', erros);
    }

    const { Op } = db.Sequelize;
    const idUsuario = req.user.idUsuario;
    const periodo = { [Op.gte]: de, [Op.lt]: ate };
    const caronaAtiva = { ativo: true, status: security.CARONA_STATUS.CONCLUIDA };
    const attrsCarona = ['idCarona', 'destino', 'data'];

    const [pagos, recebidos, partesMotorista] = await Promise.all([
      db.CaronaUsuario.findAll({
        where: { idPassageiro: idUsuario, dataPagamento: periodo },
        include: [{
          model: db.Carona,
          as: 'carona',
          required: true,
          where: caronaAtiva,
          attributes: attrsCarona,
          include: [
            { model: db.Grupo, as: 'grupo', attributes: ['nome'] },
            { model: db.Usuario, as: 'motorista', attributes: ['nome'] },
          ],
        }],
      }),
      db.CaronaUsuario.findAll({
        where: { dataPagamento: periodo },
        include: [
          {
            model: db.Carona,
            as: 'carona',
            required: true,
            where: { ...caronaAtiva, idMotorista: idUsuario },
            attributes: attrsCarona,
            include: [{ model: db.Grupo, as: 'grupo', attributes: ['nome'] }],
          },
          { model: db.Usuario, as: 'passageiro', attributes: ['nome'] },
        ],
      }),
      db.Carona.findAll({
        where: {
          ...caronaAtiva,
          idMotorista: idUsuario,
          valorMotorista: { [Op.gt]: 0 },
          dataConclusao: periodo,
        },
        attributes: [...attrsCarona, 'valorMotorista', 'dataConclusao'],
        include: [{ model: db.Grupo, as: 'grupo', attributes: ['nome'] }],
      }),
    ]);

    const movimento = (tipo, data, valor, carona, pessoa) => ({
      tipo,
      data,
      valor: Number(valor),
      idCarona: carona.idCarona,
      destino: carona.destino,
      grupoNome: carona.grupo ? carona.grupo.nome : null,
      pessoa,
    });

    const movimentos = [
      ...pagos.map((p) => movimento(
        'pagamento', p.dataPagamento, p.valorDevido, p.carona,
        p.carona.motorista ? p.carona.motorista.nome : null,
      )),
      ...partesMotorista.map((c) => movimento(
        'parte_motorista', c.dataConclusao, c.valorMotorista, c, null,
      )),
      ...recebidos.map((p) => movimento(
        'recebimento', p.dataPagamento, p.valorDevido, p.carona,
        p.passageiro ? p.passageiro.nome : null,
      )),
    ].sort((a, b) => new Date(b.data) - new Date(a.data));

    // Soma em centavos para nao acumular erro de ponto flutuante.
    const centavos = (v) => Math.round(v * 100);
    const soma = (tipos) => movimentos
      .filter((m) => tipos.includes(m.tipo))
      .reduce((s, m) => s + centavos(m.valor), 0) / 100;

    return res.status(200).json({
      de: de.toISOString(),
      ate: ate.toISOString(),
      totalGasto: soma(['pagamento', 'parte_motorista']),
      totalGanho: soma(['recebimento']),
      quantidade: movimentos.length,
      movimentos: movimentos.slice(0, EXTRATO_LIMITE_MOVIMENTOS),
    });
  } catch (err) {
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[usuario_controller.extrato]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao carregar o extrato.',
    });
  }
}

module.exports = { registrar, buscar, atualizarMe, atualizarFoto, financeiro, extrato };
