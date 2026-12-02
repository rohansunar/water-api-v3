import { Injectable,Logger } from "@nestjs/common";

@Injectable()
export class LoggerService {
    private readonly logger = new Logger(LoggerService.name);

    record(action:string,actorId:string):void {
        this.logger.log({
            action,
            actorId,
            occuredAt:new Date().toDateString()
        })
    }
}