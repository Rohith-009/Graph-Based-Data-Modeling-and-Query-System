import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export const fetchHealth   = ()       => api.get('/health').then(r => r.data)
export const fetchGraph    = (limit)  => api.get('/graph', { params: { limit } }).then(r => r.data)
export const fetchNeighbours = (id)   => api.get(`/graph/node/${encodeURIComponent(id)}`).then(r => r.data)
export const fetchTables   = ()       => api.get('/tables').then(r => r.data)
export const postQuery     = (q)      => api.post('/query', { question: q }).then(r => r.data)
export const fetchSchema   = ()       => api.get('/schema').then(r => r.data)
