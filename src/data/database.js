import AsyncStorage from '@react-native-async-storage/async-storage';
import {randomUUID} from 'expo-crypto';
import {openDatabaseAsync} from 'expo-sqlite';
import {createRepository} from './repository';

let connection;
function repository(){
  if(!connection) {
    connection=openDatabaseAsync('honeypot.db').then(db=>createRepository(db,randomUUID)).catch(error=>{
      connection=undefined;
      throw error;
    });
  }
  return connection;
}
export async function loadBook(){
  const repo=await repository();
  return repo.load(()=>AsyncStorage.getItem('honeypot.v1'));
}
export async function saveBook(book){
  const repo=await repository();
  return repo.save(book);
}
