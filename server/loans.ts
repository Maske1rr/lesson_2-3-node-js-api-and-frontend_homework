import { randomUUID } from 'node:crypto'
import type { Loan, LoanInput, Snapshot } from '../shared/loan.ts'
import { countIssued } from '../shared/loan.ts'
import { STOCK } from './seed.ts'
import { store } from './store.ts'
import { HttpError } from './http.ts'

// Чтение уже работает. Параметры URL понадобятся только для бонуса Д1.
export async function listLoans(url: URL): Promise<Snapshot> {
  const statuses = url.searchParams.getAll('status')
  if (statuses.length > 1) {
    throw new HttpError(400, 'INVALID_FILTER', 'Укажите параметр status только один раз.')
  }
  const status = statuses[0]
  if (status !== undefined && status !== 'all' && status !== 'active' && status !== 'returned') {
    throw new HttpError(400, 'INVALID_FILTER', 'Параметр status может быть all, active или returned.')
  }
  const loans = await store.list()
  if (status === 'active' || status === 'returned') {
    return { stock: STOCK, loans: loans.filter(loan => loan.status === status) }
  }
  return { stock: STOCK, loans }
}

// А1: проверка выдачи и доступного остатка.
// Сетевой ввод недоверенный; за изменение файла отвечает готовый store.edit.
function readLoanInput(body: unknown): LoanInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_INPUT', 'Отправьте объект с полями borrower и quantity.')
  }
  const { borrower, quantity } = body as Record<string, unknown>
  if (typeof borrower !== 'string' || borrower.trim() === '') {
    throw new HttpError(400, 'INVALID_INPUT', 'Укажите имя получателя.')
  }
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
    throw new HttpError(400, 'INVALID_INPUT', 'Количество должно быть целым числом от 1 до 3.')
  }
  return { borrower: borrower.trim(), quantity }
}

export async function createLoan(body: unknown): Promise<Loan> {
  const input = readLoanInput(body)
  return store.edit(draft => {
    const available = STOCK - countIssued(draft)
    if (input.quantity > available) {
      throw new HttpError(409, 'NOT_ENOUGH_STOCK', 'Недостаточно микрофонов. Доступно: ' + available + '.')
    }
    const loan: Loan = { id: randomUUID(), borrower: input.borrower, quantity: input.quantity, status: 'active' }
    draft.push(loan)
    return loan
  })
}

// А2: возврат оборудования и повторный запрос.
export async function returnLoan(id: string, body: unknown): Promise<Loan> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)
    || (body as Record<string, unknown>).status !== 'returned') {
    throw new HttpError(400, 'INVALID_RETURN', 'Отправьте объект {"status":"returned"}.')
  }
  return store.edit(draft => {
    const loan = draft.find(item => item.id === id)
    if (!loan) throw new HttpError(404, 'NOT_FOUND', 'Выдача не найдена.')
    loan.status = 'returned'
    return loan
  })
}

