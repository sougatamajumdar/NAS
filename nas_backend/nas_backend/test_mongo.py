from pymongo import MongoClient
import os
from dotenv import load_dotenv

if __name__ == "__main__":
    load_dotenv()
    uri = os.getenv("MONGODB_URI") or os.getenv("MONGO_URI")
    if uri:
        client = MongoClient(uri)
        print(client.list_database_names())
