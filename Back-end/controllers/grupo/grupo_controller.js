'use strict';

const db = require('../../models');
const AppError = require('../../utils/app_error');
const security = require('../../config/security');
const { ensureMembro } = require('../../utils/membership');

function validarNome(nome) {
  if (typeof nome !== 'string' || nome.trim().length < security.GRUPO_NOME_TAMANHO_MIN) {
    throw AppError.validation('Dados invalidos.', {
      nome: `Nome do grupo deve ter ao menos ${security.GRUPO_NOME_TAMANHO_MIN} caracteres.`,
    });
  }
  if (nome.trim().length > security.GRUPO_NOME_TAMANHO_MAX) {
    throw AppError.validation('Dados invalidos.', {
      nome: `Nome do grupo deve ter no maximo ${security.GRUPO_NOME_TAMANHO_MAX} caracteres.`,
    });
  }
}

async function criar(req, res) {
  try {
    const { nome } = req.body;
    validarNome(nome);

    // idUsuarioCriado vem do token (req.user), nunca do corpo.
    const idUsuarioCriado = req.user.idUsuario;

    // Cria o grupo e ja registra o criador como membro admin (atomico).
    const grupo = await db.sequelize.transaction(async (t) => {
      const novo = await db.Grupo.create(
        { idUsuarioCriado, nome: nome.trim() },
        { transaction: t },
      );
      await db.GrupoUsuario.create(
        { idGrupo: novo.idGrupo, idUsuario: idUsuarioCriado, isAdm: true },
        { transaction: t },
      );
      return novo;
    });

    return res.status(201).json({
      idGrupo: grupo.idGrupo,
      nome: grupo.nome,
      dataCriacao: grupo.dataCriacao,
      ativo: grupo.ativo,
      isAdm: true,
    });
  } catch (err) {
    if (err instanceof AppError) {
      const status = err.type === 'CONFLICT' ? 409 : 400;
      return res.status(status).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[grupo_controller.criar]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao criar grupo.',
    });
  }
}

async function listar(req, res) {
  try {
    // Grupos ativos em que o usuario autenticado e membro.
    const membros = await db.GrupoUsuario.findAll({
      where: { idUsuario: req.user.idUsuario },
      include: [{ model: db.Grupo, as: 'grupo', where: { ativo: true } }],
      order: [[{ model: db.Grupo, as: 'grupo' }, 'dataCriacao', 'DESC']],
    });

    const grupos = membros.map((m) => ({
      idGrupo: m.grupo.idGrupo,
      nome: m.grupo.nome,
      dataCriacao: m.grupo.dataCriacao,
      isAdm: m.isAdm,
    }));

    return res.status(200).json(grupos);
  } catch (err) {
    console.error('[grupo_controller.listar]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao listar grupos.',
    });
  }
}

async function listarMembros(req, res) {
  try {
    const idGrupo = Number(req.params.idGrupo);
    if (!Number.isInteger(idGrupo) || idGrupo <= 0) {
      throw AppError.validation('Grupo invalido.');
    }
    await ensureMembro(req.user.idUsuario, idGrupo);

    const membros = await db.GrupoUsuario.findAll({
      where: { idGrupo },
      include: [{ model: db.Usuario, as: 'usuario', attributes: ['idUsuario', 'nome', 'tipo'] }],
      order: [['isAdm', 'DESC'], [{ model: db.Usuario, as: 'usuario' }, 'nome', 'ASC']],
    });

    const lista = membros.map((m) => ({
      idUsuario: m.usuario.idUsuario,
      nome: m.usuario.nome,
      tipo: m.usuario.tipo,
      isAdm: m.isAdm,
    }));

    return res.status(200).json(lista);
  } catch (err) {
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[grupo_controller.listarMembros]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao listar membros.',
    });
  }
}

async function adicionarMembro(req, res) {
  try {
    const idGrupo = Number(req.params.idGrupo);
    if (!Number.isInteger(idGrupo) || idGrupo <= 0) {
      throw AppError.validation('Grupo invalido.');
    }

    // Precisa ser membro E admin do grupo.
    const vinculo = await ensureMembro(req.user.idUsuario, idGrupo);
    if (!vinculo.isAdm) {
      throw AppError.forbidden('Apenas administradores podem adicionar membros.');
    }

    const idUsuario = Number(req.body.idUsuario);
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) {
      throw AppError.validation('Usuario invalido.', {
        idUsuario: 'Informe um usuario valido.',
      });
    }

    const usuario = await db.Usuario.findOne({ where: { idUsuario, ativo: true } });
    if (!usuario) {
      throw AppError.notFound('Usuario nao encontrado.');
    }

    const jaMembro = await db.GrupoUsuario.findOne({ where: { idGrupo, idUsuario } });
    if (jaMembro) {
      throw AppError.conflict('Usuario ja e membro do grupo.', { campo: 'idUsuario' });
    }

    await db.GrupoUsuario.create({ idGrupo, idUsuario, isAdm: false });

    // Notifica em tempo real o proprio usuario adicionado (sala user:<id>),
    // pra lista "Meus grupos" dele atualizar sem refresh. Ele nao precisa
    // estar na sala do grupo. isAdm: false (entrou como membro comum).
    const grupo = await db.Grupo.findByPk(idGrupo);
    const io = req.app.get('io');
    if (io && grupo) {
      io.to(`user:${idUsuario}`).emit('grupo:adicionado', {
        idGrupo: grupo.idGrupo,
        nome: grupo.nome,
        dataCriacao: grupo.dataCriacao,
        isAdm: false,
      });
    }

    return res.status(201).json({
      idUsuario: usuario.idUsuario,
      nome: usuario.nome,
      tipo: usuario.tipo,
      isAdm: false,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({
        error: 'CONFLICT',
        message: 'Usuario ja e membro do grupo.',
        details: { campo: 'idUsuario' },
      });
    }
    console.error('[grupo_controller.adicionarMembro]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao adicionar membro.',
    });
  }
}

// Admin remove um membro comum do grupo. Bloqueia remover se o membro tiver
// carona aberta no grupo (como motorista ou passageiro pendente/aprovado),
// preservando o historico de caronas ja concluidas/canceladas.
async function removerMembro(req, res) {
  let t;
  let idGrupo;
  let idUsuario;
  try {
    idGrupo = Number(req.params.idGrupo);
    if (!Number.isInteger(idGrupo) || idGrupo <= 0) {
      throw AppError.validation('Grupo invalido.');
    }
    idUsuario = Number(req.params.idUsuario);
    if (!Number.isInteger(idUsuario) || idUsuario <= 0) {
      throw AppError.validation('Usuario invalido.');
    }

    t = await db.sequelize.transaction();

    const grupo = await db.Grupo.findOne({
      where: { idGrupo, ativo: true },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!grupo) {
      throw AppError.notFound('Grupo nao encontrado.');
    }

    const meuVinculo = await db.GrupoUsuario.findOne({
      where: { idGrupo, idUsuario: req.user.idUsuario },
      transaction: t,
    });
    if (!meuVinculo) {
      throw AppError.forbidden('Voce nao e membro deste grupo.');
    }
    if (!meuVinculo.isAdm) {
      throw AppError.forbidden('Apenas administradores podem remover membros.');
    }
    if (idUsuario === req.user.idUsuario) {
      throw AppError.conflict(
        'O administrador nao pode remover a si mesmo. Exclua o grupo se desejar encerra-lo.',
      );
    }

    const alvo = await db.GrupoUsuario.findOne({
      where: { idGrupo, idUsuario },
      transaction: t,
    });
    if (!alvo) {
      throw AppError.notFound('Membro nao encontrado neste grupo.');
    }
    if (alvo.isAdm) {
      throw AppError.forbidden('Nao e possivel remover outro administrador do grupo.');
    }

    const { Op } = db.Sequelize;
    const caronaAbertaMotorista = await db.Carona.count({
      where: {
        idGrupo,
        idMotorista: idUsuario,
        ativo: true,
        status: security.CARONA_STATUS.ABERTA,
      },
      transaction: t,
    });
    if (caronaAbertaMotorista > 0) {
      throw AppError.conflict(
        'Este membro tem uma carona aberta neste grupo. Conclua ou cancele a carona antes de remove-lo.',
      );
    }

    const caronaAbertaPassageiro = await db.CaronaUsuario.count({
      where: {
        idPassageiro: idUsuario,
        status: {
          [Op.in]: [
            security.CARONA_PASSAGEIRO_STATUS.PENDENTE,
            security.CARONA_PASSAGEIRO_STATUS.APROVADO,
          ],
        },
      },
      include: [
        {
          model: db.Carona,
          as: 'carona',
          required: true,
          where: {
            idGrupo,
            ativo: true,
            status: security.CARONA_STATUS.ABERTA,
          },
          attributes: [],
        },
      ],
      transaction: t,
    });
    if (caronaAbertaPassageiro > 0) {
      throw AppError.conflict(
        'Este membro participa de uma carona aberta neste grupo. Encerre a carona ou remova-o dela primeiro.',
      );
    }

    await alvo.destroy({ transaction: t });
    await t.commit();
  } catch (err) {
    if (t && !t.finished) await t.rollback().catch(() => {});
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[grupo_controller.removerMembro]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao remover membro.',
    });
  }

  // Notifica fora da transacao: tira o grupo da lista do removido, atualiza
  // a aba Membros dos demais e desconecta o removido da sala do grupo.
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${idUsuario}`).emit('grupo:removido', { idGrupo, idUsuario });
    io.to(`grupo:${idGrupo}`).emit('grupo:membro_removido', { idGrupo, idUsuario });
    if (typeof io.in === 'function') {
      io.in(`user:${idUsuario}`).socketsLeave(`grupo:${idGrupo}`);
    }
  }

  return res.status(204).send();
}

// Admin exclui (desativa) o grupo. Usa soft-delete (ativo = false) para
// preservar o historico financeiro e o extrato de caronas ja concluidas.
// Bloqueia enquanto houver carona aberta no grupo.
async function excluir(req, res) {
  let t;
  let idGrupo;
  let idsMembros = [];
  try {
    idGrupo = Number(req.params.idGrupo);
    if (!Number.isInteger(idGrupo) || idGrupo <= 0) {
      throw AppError.validation('Grupo invalido.');
    }

    t = await db.sequelize.transaction();

    const grupo = await db.Grupo.findOne({
      where: { idGrupo, ativo: true },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!grupo) {
      throw AppError.notFound('Grupo nao encontrado.');
    }

    const meuVinculo = await db.GrupoUsuario.findOne({
      where: { idGrupo, idUsuario: req.user.idUsuario },
      transaction: t,
    });
    if (!meuVinculo) {
      throw AppError.forbidden('Voce nao e membro deste grupo.');
    }
    if (!meuVinculo.isAdm) {
      throw AppError.forbidden('Apenas administradores podem excluir o grupo.');
    }

    const caronasAbertas = await db.Carona.count({
      where: {
        idGrupo,
        ativo: true,
        status: security.CARONA_STATUS.ABERTA,
      },
      transaction: t,
    });
    if (caronasAbertas > 0) {
      throw AppError.conflict(
        'Este grupo possui carona aberta. Conclua ou cancele as caronas abertas antes de excluir o grupo.',
      );
    }

    const membros = await db.GrupoUsuario.findAll({
      where: { idGrupo },
      attributes: ['idUsuario'],
      transaction: t,
    });
    idsMembros = membros.map((m) => m.idUsuario);

    grupo.ativo = false;
    await grupo.save({ transaction: t });
    await t.commit();
  } catch (err) {
    if (t && !t.finished) await t.rollback().catch(() => {});
    if (err instanceof AppError) {
      return res.status(err.httpStatus).json({
        error: err.type,
        message: err.message,
        details: err.details,
      });
    }
    console.error('[grupo_controller.excluir]', err);
    return res.status(500).json({
      error: 'INTERNAL',
      message: 'Erro interno ao excluir grupo.',
    });
  }

  const io = req.app.get('io');
  if (io) {
    io.to(`grupo:${idGrupo}`).emit('grupo:excluido', { idGrupo });
    for (const uid of idsMembros) {
      io.to(`user:${uid}`).emit('grupo:excluido', { idGrupo });
    }
    if (typeof io.in === 'function') {
      io.in(`grupo:${idGrupo}`).socketsLeave(`grupo:${idGrupo}`);
    }
  }

  return res.status(204).send();
}

module.exports = { criar, listar, listarMembros, adicionarMembro, removerMembro, excluir };
