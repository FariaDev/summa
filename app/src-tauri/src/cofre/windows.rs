use keyring::{Entry, Error};

const INDISPONIVEL: &str = "não foi possível acessar o Gerenciador de Credenciais do Windows";

fn entrada(servico: &str) -> Result<Entry, String> {
    Entry::new(servico, super::CONTA).map_err(|_| INDISPONIVEL.into())
}

pub fn gravar(servico: &str, chave: &str) -> Result<(), String> {
    entrada(servico)?
        .set_password(chave)
        .map_err(|_| INDISPONIVEL.into())
}

pub fn ler(servico: &str) -> Result<Option<String>, String> {
    match entrada(servico)?.get_password() {
        Ok(chave) => Ok(Some(chave)),
        Err(Error::NoEntry) => Ok(None),
        Err(_) => Err(INDISPONIVEL.into()),
    }
}

pub fn existe(servico: &str) -> Result<bool, String> {
    match entrada(servico)?.get_attributes() {
        Ok(_) => Ok(true),
        Err(Error::NoEntry) => Ok(false),
        Err(_) => Err(INDISPONIVEL.into()),
    }
}

pub fn apagar(servico: &str) -> Result<bool, String> {
    match entrada(servico)?.delete_credential() {
        Ok(()) => Ok(true),
        Err(Error::NoEntry) => Ok(false),
        Err(_) => Err(INDISPONIVEL.into()),
    }
}
