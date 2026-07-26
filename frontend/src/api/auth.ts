import apiClient from './client'

export interface LoginRequest {
  username: string
  password: string
}

export interface LoginResponse {
  access_token: string
  token_type: string
  username: string
}

export interface UserInfo {
  username: string
}

export async function login(req: LoginRequest): Promise<LoginResponse> {
  const res = await apiClient.post<LoginResponse>('/auth/login', req)
  return res.data
}

export async function getMe(): Promise<UserInfo> {
  const res = await apiClient.get<UserInfo>('/auth/me')
  return res.data
}
